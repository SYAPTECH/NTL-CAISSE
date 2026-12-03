const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope } = require('../services/scoping');
const { guard } = require('../services/userPermissions');
const { audit } = require('../services/businessRules');
const { alertRestRequest } = require('../services/alerts');
const { generateDailyCollections } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
// Les repos et absences contiennent des informations sur les chauffeurs.
// Les anciennes gardes par fonction restent actives pour les écritures.
router.use((req,res,next) => guard(req.method === 'GET' ? 'drivers.view' : 'drivers.update')(req,res,next));

// ---------------------------------------------------------------- jours de repos
// Liste (passés + à venir) avec filtres
router.get('/rest-days', (req, res) => {
  const db = getDb();
  const { driverId, from, to } = req.query;
  const where = [];
  const args = [];
  // Isolement : un responsable d'unité / un caissier ne voit que les repos des
  // chauffeurs de sa propre unité (sa caisse).
  const scope = scopeClause(req.user, 'd');
  if (scope.clause) { where.push(scope.clause); args.push(...scope.args); }
  if (driverId) { where.push('r.driver_id = ?'); args.push(driverId); }
  if (from) { where.push('r.rest_date >= ?'); args.push(from); }
  if (to) { where.push('r.rest_date <= ?'); args.push(to); }
  const rows = db.prepare(
    `SELECT r.*, d.last_name, d.first_name, d.matricule, u.name AS unit_name,
            a.full_name AS approved_by_name, rd.full_name AS requested_by_name
     FROM driver_rest_days r
     JOIN drivers d ON d.id = r.driver_id
     LEFT JOIN units u ON u.id = d.unit_id
     LEFT JOIN users a ON a.id = r.approved_by
     LEFT JOIN users rd ON rd.id = r.requested_by
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY r.rest_date DESC`
  ).all(...args);
  res.json(rows);
});

// Enregistrer un repos prévu ou une demande de repos
router.post('/rest-days', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { driverId, restDate, kind = 'prevu', justification } = req.body || {};
  if (!driverId || !restDate) return res.status(400).json({ error: 'Chauffeur et date obligatoires' });
  const db = getDb();
  const driver = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!driver) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (!inScope(req.user, driver)) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const status = kind === 'demande' ? 'en_attente' : 'prevu';
  const finalKind = kind === 'demande' ? 'demande' : 'prevu';
  try {
    const info = db.prepare(
      `INSERT INTO driver_rest_days (driver_id, rest_date, kind, status, justification, requested_by)
       VALUES (?,?,?,?,?,?)`
    ).run(driverId, restDate, finalKind, status, justification || null, req.user.id);
    // Repos approuvés ne génèrent pas d'alerte de retard ; une demande en attente déclenche l'alerte.
    if (status === 'en_attente') {
      const row = db.prepare(
        `SELECT r.*, d.last_name, d.first_name, d.unit_id AS unit_id
         FROM driver_rest_days r JOIN drivers d ON d.id = r.driver_id WHERE r.id=?`
      ).get(info.lastInsertRowid);
      const responsable = db.prepare(
        `SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='responsable_unite' AND u.unit_id=? LIMIT 1`
      ).get(driver.unit_id);
      alertRestRequest(db, { ...row, responsable_unit_id: responsable ? responsable.id : null });
    }
    audit(req.user, 'enregistrement_repos', 'driver_rest_day', info.lastInsertRowid, { driverId, restDate, kind: finalKind });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Ce jour est déjà enregistré pour ce chauffeur' });
  }
});

// Accepter / refuser une demande (ou un repos) — avec justification obligatoire au refus
router.post('/rest-days/:id/decide', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { decision, justification } = req.body || {};
  if (!['approuve', 'refuse'].includes(decision)) return res.status(400).json({ error: 'Décision invalide' });
  if (decision === 'refuse' && !justification) return res.status(400).json({ error: 'Le motif de refus est obligatoire' });
  const db = getDb();
  const r = db.prepare(
    `SELECT r.*, d.unit_id AS driver_unit_id FROM driver_rest_days r JOIN drivers d ON d.id=r.driver_id WHERE r.id=?`
  ).get(req.params.id);
  if (!r) return res.status(404).json({ error: 'Repos introuvable' });
  if (!inScope(req.user, { unit_id: r.driver_unit_id })) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const decided = db.transaction(() => {
    // Une décision concurrente ne doit pas écraser la première.
    const result = db.prepare(
      `UPDATE driver_rest_days SET status=?, kind=?, approved_by=?, approved_at=datetime('now'), justification=?
       WHERE id=? AND status IN ('en_attente','prevu') AND rest_date=?
       AND EXISTS (SELECT 1 FROM drivers d WHERE d.id=driver_rest_days.driver_id AND d.unit_id IS ?)`
    ).run(decision, decision, req.user.id, justification || null, r.id, r.rest_date, r.driver_unit_id);
    if (!result.changes) return false;
    audit(req.user, 'decision_repos', 'driver_rest_day', r.id, { decision, justification });
    // La décision et le recalcul sont indivisibles.
    generateDailyCollections(db, r.rest_date);
    return true;
  }).immediate();
  if (!decided) return res.status(409).json({error:'Ce repos a déjà été traité ou modifié. Actualisez la liste.'});
  res.json({ ok: true });
});

// Modifier un calendrier de repos avec justification
router.put('/rest-days/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { restDate, justification } = req.body || {};
  if (!justification) return res.status(400).json({ error: 'La justification est obligatoire pour modifier un calendrier' });
  const db = getDb();
  const r = db.prepare(
    `SELECT r.*, d.unit_id AS driver_unit_id FROM driver_rest_days r JOIN drivers d ON d.id=r.driver_id WHERE r.id=?`
  ).get(req.params.id);
  if (!r) return res.status(404).json({ error: 'Repos introuvable' });
  if (!inScope(req.user, { unit_id: r.driver_unit_id })) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  db.prepare(`UPDATE driver_rest_days SET rest_date=?, kind='modifie', status='modifie', justification=? WHERE id=?`)
    .run(restDate || r.rest_date, justification, r.id);
  audit(req.user, 'modification_calendrier_repos', 'driver_rest_day', r.id, { restDate, justification });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- demandes d'absence
router.get('/absences', (req, res) => {
  const db = getDb();
  const { driverId, status } = req.query;
  const where = [];
  const args = [];
  const scope = scopeClause(req.user, 'd');
  if (scope.clause) { where.push(scope.clause); args.push(...scope.args); }
  if (driverId) { where.push('a.driver_id = ?'); args.push(driverId); }
  if (status) { where.push('a.status = ?'); args.push(status); }
  const rows = db.prepare(
    `SELECT a.*, d.last_name, d.first_name, d.matricule, u.name AS unit_name, h.full_name AS handled_by_name
     FROM absence_requests a
     JOIN drivers d ON d.id = a.driver_id
     LEFT JOIN units u ON u.id = d.unit_id
     LEFT JOIN users h ON h.id = a.handled_by
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.absence_date DESC`
  ).all(...args);
  res.json(rows);
});

router.post('/absences', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { driverId, absenceDate, reason } = req.body || {};
  if (!driverId || !absenceDate || !reason) return res.status(400).json({ error: 'Chauffeur, date et motif obligatoires' });
  const db = getDb();
  const driver = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!driver) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (!inScope(req.user, driver)) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  try {
    const info = db.prepare(
      `INSERT INTO absence_requests (driver_id, absence_date, reason, status) VALUES (?,?,?,'en_attente')`
    ).run(driverId, absenceDate, reason);
    audit(req.user, 'demande_absence', 'absence_request', info.lastInsertRowid, { driverId, absenceDate });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Demande déjà existante pour cette date' });
  }
});

router.post('/absences/:id/decide', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { decision, rejectionReason } = req.body || {};
  if (!['accepte', 'refuse'].includes(decision)) return res.status(400).json({ error: 'Décision invalide' });
  if (decision === 'refuse' && !rejectionReason) return res.status(400).json({ error: 'Le motif de refus est obligatoire' });
  const db = getDb();
  const a = db.prepare(
    `SELECT a.*, d.unit_id AS driver_unit_id FROM absence_requests a JOIN drivers d ON d.id=a.driver_id WHERE a.id=?`
  ).get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Demande introuvable' });
  if (!inScope(req.user, { unit_id: a.driver_unit_id })) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const decided = db.transaction(() => {
    const result = db.prepare(
      `UPDATE absence_requests SET status=?, handled_by=?, handled_at=datetime('now'), rejection_reason=?
       WHERE id=? AND status='en_attente'
       AND EXISTS (SELECT 1 FROM drivers d WHERE d.id=absence_requests.driver_id AND d.unit_id IS ?)`
    ).run(decision, req.user.id, rejectionReason || null, a.id, a.driver_unit_id);
    if (!result.changes) return false;
    audit(req.user, 'decision_absence', 'absence_request', a.id, { decision });
    return true;
  }).immediate();
  if (!decided) return res.status(409).json({error:'Cette absence a déjà été traitée ou modifiée. Actualisez la liste.'});
  res.json({ ok: true });
});

module.exports = router;
