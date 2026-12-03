#!/usr/bin/env node
'use strict';
// Restauration au démarrage seulement si la base ne contient aucun utilisateur
// ni paiement. --check vérifie le dépôt et la sauvegarde sans restaurer.
// Les requêtes authentifiées vont uniquement à api.github.com (jamais de
// redirection ni de jeton dans une URL, un journal ou raw.githubusercontent).
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;

function get(url, token, accept, maxBytes = MAX_BACKUP_BYTES) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hostname !== 'api.github.com' || u.port || u.username || u.password) return reject(new Error('Destination GitHub non autorisée'));
    const headers = { 'User-Agent': 'ntl-caisse-restore', Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = https.get(u, { headers }, res => {
      // Ne jamais transmettre le jeton lors d'une redirection.
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`GitHub HTTP ${res.statusCode}`)); return; }
      const chunks = []; let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { res.destroy(); reject(new Error('Sauvegarde trop volumineuse')); }
        else chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('Délai GitHub dépassé')));
  });
}
function repoPath(repo) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Dépôt GitHub invalide');
  return repo.split('/').map(encodeURIComponent).join('/');
}
function blobHash(buf) { return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex'); }
function validateSqlite(filename, { allowDemo = false } = {}) {
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('Intégrité SQLite invalide');
    const required = ['users', 'roles', 'payments', 'schema_migrations'];
    const found = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name));
    if (!required.every(x => found.has(x))) throw new Error('Schéma de sauvegarde incomplet');
    if (!allowDemo && found.has('ntl_test_fictif_ne_jamais_restaurer_en_production')) throw new Error('Sauvegarde fictive interdite en production');
    if (db.prepare('SELECT COUNT(*) n FROM users').get().n < 1) throw new Error('Sauvegarde sans utilisateur : restauration refusée');
  } finally { db.close(); }
}
async function fetchBackup({ repo, branch, token, request = get }) {
  const root = `https://api.github.com/repos/${repoPath(repo)}/contents/backups`;
  const query = `?ref=${encodeURIComponent(branch)}`;
  const listAt = async url => {
    const response = await request(url + query, token, 'application/vnd.github+json', 8 * 1024 * 1024);
    let list;
    try { list = JSON.parse(response.toString('utf8')); } catch (_) { throw new Error('Liste de sauvegardes GitHub invalide'); }
    if (!Array.isArray(list) || list.length >= 1000) throw new Error('Liste de sauvegardes GitHub invalide ou tronquée');
    return list;
  };
  const validName = /^ntl-caisse-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/;
  const rootList = await listAt(root);
  const candidates = rootList.filter(f => f.type === 'file' && validName.test(f.name)).map(f => ({...f, url:root + '/' + encodeURIComponent(f.name)}));
  // Nouveau rangement : année/mois/jour, aucune rotation destructrice.
  // S'il existe, un dossier incomplet ou inaccessible bloque au lieu de
  // restaurer silencieusement une ancienne copie à la racine.
  if (rootList.some(f => f.type === 'dir' && f.name === 'daily')) {
    let dir = root + '/daily';
    for (const pattern of [/^\d{4}$/, /^(0[1-9]|1[0-2])$/, /^(0[1-9]|[12]\d|3[01])$/]) {
      const entries = (await listAt(dir)).filter(f => f.type === 'dir' && pattern.test(f.name)).sort((a,b)=>b.name.localeCompare(a.name));
      if (!entries.length) throw new Error('Dossier de sauvegarde récente incomplet : restauration refusée');
      dir += '/' + entries[0].name;
    }
    const date = dir.match(/\/(\d{4})\/(\d{2})\/(\d{2})$/);
    const daily = (await listAt(dir)).filter(f => f.type === 'file' && validName.test(f.name) && f.name.startsWith(`ntl-caisse-${date[1]}-${date[2]}-${date[3]}T`));
    if (!daily.length) throw new Error('Dernier dossier sans sauvegarde admissible : restauration refusée');
    candidates.push(...daily.map(f => ({...f, url:dir + '/' + encodeURIComponent(f.name)})));
  }
  candidates.sort((a,b)=>b.name.localeCompare(a.name));
  if (!candidates.length) throw new Error('Aucune sauvegarde admissible trouvée');
  const latest = candidates[0];
  if (!/^[a-f0-9]{40}$/.test(latest.sha || '') || !Number.isSafeInteger(latest.size) || latest.size <= 0 || latest.size > MAX_BACKUP_BYTES) throw new Error('Dernière sauvegarde invalide ou trop volumineuse ; aucune version ancienne restaurée');
  // Même API authentifiée pour les fichiers publics et privés.
  const bytes = await request(latest.url + query, token, 'application/vnd.github.raw+json');
  if (bytes.length !== latest.size || blobHash(bytes) !== latest.sha) throw new Error('Taille ou empreinte Git de la sauvegarde incorrecte');
  return { name: latest.name, bytes };
}
async function main(args = process.argv.slice(2), dependencies = {}) {
  if (args.some(a => a !== '--check')) throw new Error('Argument inconnu');
  const check = args.includes('--check');
  const repo = process.env.BACKUP_REPO || 'SYAPTECH/NTL-CAISSE';
  const branch = process.env.BACKUP_BRANCH || 'backups';
  const token = process.env.BACKUP_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '';
  if (check && !token) throw new Error('--check exige BACKUP_GITHUB_TOKEN pour vérifier la configuration privée');
  const { getDb, resetConnection } = require('../server/src/db/database');
  const config = require('../server/src/config');
  let db;
  if (!check) {
    db = getDb();
    // Les migrations créent des métadonnées et un montant initial. Toute autre
    // donnée, même sans utilisateur ou paiement, interdit le remplacement.
    const migrationTables = new Set(['schema_migrations','roles','permissions','role_permissions','payment_amount_settings','payment_amount_history','permission_revision','sqlite_sequence']);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name);
    const nonEmpty = tables.filter(t => !migrationTables.has(t)).some(t => db.prepare(`SELECT 1 FROM "${t.replace(/"/g, '""')}" LIMIT 1`).get());
    const otherAmounts = db.prepare("SELECT 1 FROM payment_amount_settings WHERE amount<>30000 OR COALESCE(updated_by,'')<>'migration' LIMIT 1").get() ||
      db.prepare("SELECT 1 FROM payment_amount_history WHERE new_amount<>30000 OR COALESCE(changed_by,'')<>'migration' LIMIT 1").get();
    // La migration 016 crée exactement (1,0). Tout autre état indique une
    // activité réelle et interdit le remplacement, même sans utilisateur.
    const revisions = tables.includes('permission_revision') ? db.prepare('SELECT id,version FROM permission_revision').all() : [];
    const otherRevision = revisions.length > 1 || revisions.some(r => r.id !== 1 || r.version !== 0);
    if (nonEmpty || otherAmounts || otherRevision) { console.log('[restore] Base existante non vide : aucune restauration.'); resetConnection(); return; }
  }
  const backup = await (dependencies.fetchBackup || fetchBackup)({ repo, branch, token });
  const dir = check ? os.tmpdir() : path.dirname(path.resolve(config.dbFile));
  const temp = path.join(dir, `.ntl-verification-${crypto.randomBytes(16).toString('hex')}.db`);
  try {
    fs.writeFileSync(temp, backup.bytes, { flag: 'wx', mode: 0o600 });
    validateSqlite(temp, { allowDemo: process.env.ISOLATED_DEMO === '1' });
    // La lecture SQLite peut créer ses propres fichiers auxiliaires temporaires.
    // Ne jamais perdre un WAL non vide ; retirer seulement ceux de ce fichier.
    if (fs.existsSync(temp + '-wal') && fs.statSync(temp + '-wal').size > 0) throw new Error('WAL temporaire non vide : vérification interrompue');
    for (const suffix of ['-wal', '-shm']) if (fs.existsSync(temp + suffix)) fs.unlinkSync(temp + suffix);
    if (check) {
      console.log(`[restore] Sauvegarde vérifiée : ${backup.name} (${backup.bytes.length} octets). Aucune restauration.`);
      console.log('[restore] Le test authentifié sur un dépôt public ne prouve pas les droits après passage en privé.');
      resetConnection(); return;
    }
    // Archive l'état préexistant avant remplacement. Même vide il reste conservé.
    const { BACKUP_DIR } = require('../server/src/services/backup');
    fs.mkdirSync(BACKUP_DIR, { recursive:true });
    const safety = path.join(BACKUP_DIR, `pre-restore-${new Date().toISOString().replace(/[:.]/g,'-')}-${crypto.randomBytes(4).toString('hex')}.db`);
    await db.backup(safety);
    const checkDb = new Database(safety, {readonly:true,fileMustExist:true});
    const ok = checkDb.pragma('quick_check', {simple:true}); checkDb.close();
    if (ok !== 'ok') throw new Error('Sauvegarde de sécurité invalide');
    const wal = db.pragma('wal_checkpoint(TRUNCATE)');
    if (wal.some(x => x.busy)) throw new Error('Base occupée, restauration refusée');
    resetConnection();
    const walPath = config.dbFile + '-wal';
    if (fs.existsSync(walPath) && fs.statSync(walPath).size > 0) throw new Error('WAL non vide, restauration refusée');
    fs.renameSync(temp, config.dbFile); // même système de fichiers, remplacement atomique
    console.log(`[restore] Sauvegarde authentifiée vérifiée et restaurée : ${backup.name}.`);
  } finally {
    const walFile = temp + '-wal';
    if (fs.existsSync(walFile) && fs.statSync(walFile).size > 0) {
      console.error('[restore] Fichiers temporaires conservés pour examen sécurisé : ' + temp);
    } else {
      for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(temp + suffix)) fs.unlinkSync(temp + suffix);
    }
  }
}
if (require.main === module) main().catch(e => { console.error('[restore] Échec, aucune seed automatique : ' + e.message); process.exitCode = 1; });
module.exports = { get, fetchBackup, validateSqlite, blobHash, main };
