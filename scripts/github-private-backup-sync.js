#!/usr/bin/env node
'use strict';
// Préparation locale : sauvegarde privée uniquement, jamais appelée par le workflow actuel.
// Aucun repli public ; aucune suppression ni rotation ; une collision n'est pas écrasée.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { validateSqlite, blobHash } = require('./restore-from-github');
const MAX_BYTES = 100 * 1024 * 1024;
const REPO = 'SYAPTECH/NTL-CAISSE-SAUVEGARDES-PRIVEES';
const SOURCE = 'https://ntl-caisse.onrender.com';
const BRANCH = 'main'; // Jamais la branche test-restauration.
const GH = `https://api.github.com/repos/${REPO}`;

async function request(url, { method = 'GET', headers = {}, body, maxBytes = MAX_BYTES } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.username || u.password || u.port ||
      !['api.github.com', 'ntl-caisse.onrender.com'].includes(u.hostname)) throw Error('Hôte non autorisé');
  const response = await fetch(u, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(45000) });
  const length = Number(response.headers.get('content-length') || 0);
  if (length > maxBytes) throw Error('Réponse trop volumineuse');
  const chunks = []; let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.length;
    if (size > maxBytes) throw Error('Réponse trop volumineuse');
    chunks.push(Buffer.from(chunk));
  }
  return { status: response.status, body: Buffer.concat(chunks) };
}
function parseJson(response, label) {
  try { return JSON.parse(response.body.toString('utf8')); } catch (_) { throw Error(`${label} : réponse JSON invalide`); }
}
function checkStatus(response, allowed, label) {
  if (!allowed.includes(response.status)) throw Error(`${label} : HTTP ${response.status}`);
}
function validateProductionCopy(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntl-private-sync-'));
  const filename = path.join(dir, 'snapshot.db');
  try {
    fs.writeFileSync(filename, buf, { mode: 0o600, flag: 'wx' });
    validateSqlite(filename);
    const db = new Database(filename, { readonly: true, fileMustExist: true });
    try {
      const marker = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ntl_test_fictif_ne_jamais_restaurer_en_production'").get();
      if (marker) throw Error('Copie fictive interdite dans les sauvegardes de production');
    } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function sync({ token, username, password, transport = request, validate = validateProductionCopy }) {
  if (!token || !username || !password) throw Error('Jeton d’écriture privé et identifiants de sauvegarde requis');
  const ghHeaders = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ntl-private-backup' };
  async function ensurePrivate() {
    const reply = await transport(GH, { headers: ghHeaders, maxBytes: 2 * 1024 * 1024 });
    checkStatus(reply, [200], 'Vérification du dépôt');
    const info = parseJson(reply, 'Dépôt');
    if (info.private !== true || info.full_name !== REPO) throw Error('Destination non privée ou incorrecte : abandon');
  }
  await ensurePrivate(); // Aucun accès à la production avant la vérification de destination.
  const login = await transport(`${SOURCE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }), maxBytes: 2 * 1024 * 1024 });
  checkStatus(login, [200], 'Authentification NTL');
  const access = parseJson(login, 'Authentification').accessToken;
  if (typeof access !== 'string' || !access) throw Error('Jeton de session NTL absent');
  const appHeaders = { Authorization: `Bearer ${access}` };
  // L'ancienne version peut supprimer toute sauvegarde locale pendant sa rotation.
  // Les deux marqueurs suivants identifient les versions connues : rotation
  // limitée aux copies régulières, ou absence de suppression automatique locale.
  const health = await transport(`${SOURCE}/api/health`, { maxBytes: 2 * 1024 * 1024 });
  checkStatus(health, [200], 'Vérification version sauvegarde');
  const safeRotation = ['regular-only-v1', 'no-auto-delete-v2'].includes(parseJson(health, 'Vérification version sauvegarde').backupRotation);
  const existingBackups = await transport(`${SOURCE}/api/backups`, { headers: appHeaders, maxBytes: 2 * 1024 * 1024 });
  checkStatus(existingBackups, [200], 'Inventaire sauvegardes');
  const localList = parseJson(existingBackups, 'Inventaire sauvegardes');
  if (!Array.isArray(localList) || (!safeRotation && localList.length >= 25)) throw Error('Inventaire invalide ou trop plein : création refusée pour protéger les sauvegardes existantes');
  const snap = await transport(`${SOURCE}/api/backups`, { method: 'POST', headers: { ...appHeaders, 'Content-Type': 'application/json' }, body: '{}', maxBytes: 2 * 1024 * 1024 });
  checkStatus(snap, [200, 201], 'Création sauvegarde');
  const file = parseJson(snap, 'Création sauvegarde').file;
  if (typeof file !== 'string') throw Error('Nom de sauvegarde absent');
  const name = file.split(/[\\/]/).pop();
  if (!/^ntl-caisse-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/.test(name)) throw Error('Nom de sauvegarde invalide');
  const got = await transport(`${SOURCE}/api/backups/${encodeURIComponent(name)}/download`, { headers: appHeaders, maxBytes: MAX_BYTES });
  checkStatus(got, [200], 'Téléchargement sauvegarde');
  if (!got.body.length) throw Error('Sauvegarde vide');
  validate(got.body);
  // Une arborescence par date évite la limite de 1000 entrées par dossier
  // de l'API GitHub, sans supprimer ni écraser les anciennes sauvegardes.
  const date = name.match(/^ntl-caisse-(\d{4})-(\d{2})-(\d{2})T/);
  const endpoint = `${GH}/contents/backups/daily/${date[1]}/${date[2]}/${date[3]}/${encodeURIComponent(name)}`;
  const existing = await transport(`${endpoint}?ref=${BRANCH}`, { headers: ghHeaders, maxBytes: 2 * 1024 * 1024 });
  if (existing.status !== 404) throw Error(existing.status === 200 ? 'Collision : sauvegarde existante non écrasée' : `Recherche de collision : HTTP ${existing.status}`);
  await ensurePrivate(); // Re-vérifier immédiatement avant l'envoi des octets.
  const upload = await transport(endpoint, { method: 'PUT', headers: { ...ghHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `sauvegarde privée ${name}`, content: got.body.toString('base64'), branch: BRANCH }), maxBytes: 2 * 1024 * 1024 });
  checkStatus(upload, [201], 'Envoi privé');
  const saved = parseJson(upload, 'Envoi privé');
  if (saved.content?.sha !== blobHash(got.body)) throw Error('Empreinte Git retournée incorrecte');
  const reread = await transport(`${endpoint}?ref=${BRANCH}`, { headers: { ...ghHeaders, Accept: 'application/vnd.github.raw+json' }, maxBytes: MAX_BYTES });
  checkStatus(reread, [200], 'Relecture privée');
  const expected = crypto.createHash('sha256').update(got.body).digest('hex');
  if (crypto.createHash('sha256').update(reread.body).digest('hex') !== expected) throw Error('Relecture privée différente de la sauvegarde envoyée');
  return { name, size: got.body.length, sha256: expected };
}
if (require.main === module) sync({ token: process.env.PRIVATE_BACKUP_WRITE_TOKEN, username: process.env.NTL_ADMIN_USER, password: process.env.NTL_ADMIN_PASS })
  .then(r => console.log(`Sauvegarde privée vérifiée : ${r.name} (${r.size} octets ; SHA-256 ${r.sha256})`))
  .catch(e => { console.error(`Sauvegarde privée interrompue : ${e.message}`); process.exitCode = 1; });
module.exports = { sync, request, validateProductionCopy, REPO, SOURCE, BRANCH };
