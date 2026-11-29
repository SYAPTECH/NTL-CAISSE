// Moteur de génération massive de documents — traitement par lots en arrière-plan.
// Ne bloque pas l'application : le job est traité par tranches (chunks) avec
// setImmediate, suivi de progression en base, fichier final téléchargeable.
const path = require('path');
const fs = require('fs');
const archiver = require('archiver');
const { getDb } = require('../db/database');
const config = require('../config');
const { recusConsolidePdf } = require('./pdf');
const { recusConsolideExcel, workbookBuffer } = require('./excel');

const EXPORT_DIR = path.join(__dirname, '..', '..', 'data', 'exports');

function ensureExportDir() { if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true }); }

// Construit la clause WHERE commune à partir des filtres.
function buildFilters(filters) {
  const f = filters || {};
  const where = [];
  const args = [];
  if (f.date) { where.push('p.payment_date = ?'); args.push(f.date); }
  if (f.dateFrom) { where.push('p.payment_date >= ?'); args.push(f.dateFrom); }
  if (f.dateTo) { where.push('p.payment_date <= ?'); args.push(f.dateTo); }
  if (f.driverId) { where.push('p.driver_id = ?'); args.push(Number(f.driverId)); }
  if (f.vehicleId) { where.push('p.vehicle_id = ?'); args.push(Number(f.vehicleId)); }
  if (f.cashierId) { where.push('p.cashier_id = ?'); args.push(Number(f.cashierId)); }
  if (f.unitId) { where.push('p.unit_id = ?'); args.push(Number(f.unitId)); }
  if (f.method) { where.push('p.payment_method = ?'); args.push(f.method); }
  if (f.status) { where.push('p.status = ?'); args.push(f.status); }
  return { clause: where.join(' AND '), args };
}

const QUERY = `SELECT p.*, d.matricule AS driver_matricule, d.last_name AS driver_last_name,
  d.first_name AS driver_first_name, v.registration AS vehicle_registration,
  v.brand AS vehicle_brand, v.model AS vehicle_model,
  u.name AS unit_name, c.full_name AS cashier_name
  FROM payments p
  JOIN drivers d ON d.id = p.driver_id
  LEFT JOIN vehicles v ON v.id = p.vehicle_id
  LEFT JOIN units u ON u.id = p.unit_id
  LEFT JOIN users c ON c.id = p.cashier_id
  {{CLAUSE}}`;

function countPayments(filters) {
  const db = getDb();
  const { clause, args } = buildFilters(filters);
  const where = clause ? `WHERE ${clause}` : '';
  const sql = `SELECT COUNT(*) AS n FROM payments p ${where}`;
  return db.prepare(sql).get(...args).n;
}

function getPayments(filters, limit, offset) {
  const db = getDb();
  const { clause, args } = buildFilters(filters);
  const where = clause ? `WHERE ${clause}` : '';
  const sql = QUERY.replace('{{CLAUSE}}', where) + ' ORDER BY p.payment_date DESC, p.payment_time DESC LIMIT ? OFFSET ?';
  return db.prepare(sql).all(...args, limit, offset);
}

// Filtres d'isolement imposés par profil : un caissier ne génère que ses propres
// reçus ; un responsable d'unité uniquement ceux de son unité. Ces filtres
// l'emportent sur les filtres fournis par l'utilisateur (ne peuvent être contournés).
function userScopeFilters(user) {
  if (!user) return {};
  if (user.role_code === 'caissier') return { cashierId: user.id };
  if (user.role_code === 'responsable_unite') return { unitId: user.unit_id };
  return {};
}

function createJob({ jobType, format, filters, user }) {
  const db = getDb();
  ensureExportDir();
  // Les filtres d'isolement du profil sont appliqués en priorité.
  const effectiveFilters = { ...(filters || {}), ...userScopeFilters(user) };
  const total = countPayments(effectiveFilters);
  const info = db.prepare(
    `INSERT INTO batch_jobs (job_type, format, filters, total, status, created_by, created_by_name)
     VALUES (?,?,?,?,?,?,?)`
  ).run(jobType, format, JSON.stringify(effectiveFilters), total, 'en_attente',
    user ? user.id : null, user ? user.full_name : null);
  return db.prepare('SELECT * FROM batch_jobs WHERE id=?').get(info.lastInsertRowid);
}

function getJob(id) {
  return getDb().prepare('SELECT * FROM batch_jobs WHERE id=?').get(id);
}

function listJobs(limit = 30) {
  return getDb().prepare('SELECT * FROM batch_jobs ORDER BY id DESC LIMIT ?').all(limit);
}

// Traitement par lots : chaque chunk est suivi par setImmediate pour libérer l'event loop.
async function processJob(jobId) {
  const db = getDb();
  let job = getJob(jobId);
  if (!job) return;
  db.prepare("UPDATE batch_jobs SET status='en_cours', started_at=datetime('now') WHERE id=?").run(jobId);

  const filters = JSON.parse(job.filters || '{}');
  const total = job.total;
  const CHUNK = 500;
  let processed = 0;
  let failed = 0;

  try {
    const all = [];
    for (let offset = 0; offset < total; offset += CHUNK) {
      const rows = getPayments(filters, CHUNK, offset);
      all.push(...rows);
      processed += rows.length;
      db.prepare('UPDATE batch_jobs SET processed=?, failed=? WHERE id=?').run(processed, failed, jobId);
      // Ne pas bloquer l'event loop : on libère entre les tranches.
      await new Promise((r) => setImmediate(r));
    }

    // Génération du fichier final selon le format.
    ensureExportDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    let fileName;
    let filePath;

    if (job.format === 'xlsx') {
      const wb = await recusConsolideExcel(all);
      const buf = await workbookBuffer(wb);
      fileName = `recus-versements-${stamp}.xlsx`;
      filePath = path.join(EXPORT_DIR, fileName);
      fs.writeFileSync(filePath, buf);
    } else if (job.format === 'pdf') {
      const doc = recusConsolidePdf(all);
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      const done = new Promise((resolve) => doc.on('end', resolve));
      fileName = `recus-versements-${stamp}.pdf`;
      filePath = path.join(EXPORT_DIR, fileName);
      doc.pipe(fs.createWriteStream(filePath));
      doc.end();
      await done;
    } else { // zip : Excel + PDF consolidés.
      const wb = await recusConsolideExcel(all);
      const xlsxBuf = await workbookBuffer(wb);
      // Génère le PDF en mémoire (buffer), puis l'ajoute au zip.
      const doc = recusConsolidePdf(all);
      const pdfChunks = [];
      const pdfDone = new Promise((resolve) => {
        doc.on('data', (c) => pdfChunks.push(c));
        doc.on('end', resolve);
      });
      doc.end();
      await pdfDone;
      const pdfBuf = Buffer.concat(pdfChunks);
      fileName = `recus-versements-${stamp}.zip`;
      filePath = path.join(EXPORT_DIR, fileName);
      const out = fs.createWriteStream(filePath);
      const archive = archiver('zip', { zlib: { level: 6 } });
      out.on('close', () => { archive.destroy(); });
      archive.pipe(out);
      archive.append(xlsxBuf, { name: fileName.replace('.zip', '.xlsx') });
      archive.append(pdfBuf, { name: fileName.replace('.zip', '.pdf') });
      await archive.finalize();
      await new Promise((r) => out.on('close', r));
    }

    const size = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
    db.prepare(`UPDATE batch_jobs SET status='termine', processed=?, failed=?, file_path=?, file_name=?, file_size=?, finished_at=datetime('now') WHERE id=?`)
      .run(processed, failed, filePath, fileName, size, jobId);
  } catch (e) {
    db.prepare(`UPDATE batch_jobs SET status='echoue', error=?, finished_at=datetime('now') WHERE id=?`)
      .run(String(e && e.message || e), jobId);
  }
}

// Lance un job en arrière-plan (non bloquant).
function launchJob(jobId) {
  setImmediate(() => { processJob(jobId).catch(() => {}); });
}

module.exports = { createJob, getJob, listJobs, launchJob, buildFilters, countPayments, EXPORT_DIR };
