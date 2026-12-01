/**
 * NTL GESTION CAISSE — Service de synchronisation des sauvegardes vers GitHub
 * Pousse les sauvegardes SQLite (copie .db) vers une branche dédiée `backups`
 * du repo GitHub, afin que les données survivent à la reconstruction
 * d'instance sur Render (disque éphémère).
 *
 * Variables d'environnement :
 *   GITHUB_TOKEN   — token de dépôt (repo scope)
 *   GITHUB_OWNER   — propriétaire du repo (ex: SYAPTECH)
 *   GITHUB_REPO    — nom du repo (ex: ntl-caisse)
 *   BACKUP_RETENTION — nombre de sauvegardes à conserver sur GitHub (défaut 30)
 */
const fs = require('fs');
const path = require('path');
const { createBackup, BACKUP_DIR } = require('./backup');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GITHUB_OWNER = process.env.GITHUB_OWNER || 'SYAPTECH';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ntl-caisse';
const BACKUP_RETENTION = parseInt(process.env.BACKUP_RETENTION || '30', 10);
const BACKUP_BRANCH = process.env.BACKUP_BRANCH || 'backups';

const API = 'https://api.github.com';

function api(method, url, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = require('https').request(
      url,
      {
        method,
        headers: {
          Authorization: `token ${GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'User-Agent': 'NTL-CAISSE-Backup',
        },
      },
      (res) => {
        let out = '';
        res.on('data', (c) => (out += c));
        res.on('end', () => {
          let parsed = null;
          try { parsed = out ? JSON.parse(out) : null; } catch (e) { parsed = out; }
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

// Pousse un fichier vers GitHub (contents API, base64).
async function pushFile(filePath, message) {
  const relPath = path.join('backups', path.basename(filePath));
  const content = fs.readFileSync(filePath).toString('base64');
  const shaRes = await api('GET', `${API}/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${relPath}?ref=${BACKUP_BRANCH}`);
  const sha = shaRes.status === 200 && shaRes.data && shaRes.data.sha ? shaRes.data.sha : null;
  const body = { message, content, branch: BACKUP_BRANCH };
  if (sha) body.sha = sha;
  const res = await api('PUT', `${API}/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${relPath}`, body);
  if (res.status >= 200 && res.status < 300) return { ok: true, path: relPath, sha: res.data && res.data.sha };
  return { ok: false, path: relPath, status: res.status, error: (res.data && res.data.message) || 'unknown' };
}

// Liste les fichiers sur la branche backups (pour la rotation GitHub).
async function listGithubBackups() {
  const res = await api('GET', `${API}/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/backups?ref=${BACKUP_BRANCH}`);
  if (res.status !== 200 || !Array.isArray(res.data)) return [];
  return res.data
    .filter((f) => f.name && f.name.endsWith('.db'))
    .map((f) => ({ name: f.name, sha: f.sha }));
}

// Supprime un fichier sur GitHub.
async function deleteGithubBackup(name, sha) {
  const res = await api('DELETE', `${API}/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/backups/${name}`, {
    message: `delete old backup ${name}`,
    branch: BACKUP_BRANCH,
    sha,
  });
  return res.status >= 200 && res.status < 300;
}

/**
 * Exécute une sauvegarde complète :
 *   1. copie SQLite locale (createBackup),
 *   2. push sur GitHub branche `backups`,
 *   3. rotation : nettoyage des fichiers les plus anciens sur GitHub (BACKUP_RETENTION).
 */
async function runBackupWithSync(db) {
  // La nouvelle sauvegarde est envoyée par le workflow privé vérifié. Ne
  // jamais laisser l'ancien synchroniseur viser la branche « main » du dépôt
  // public lorsque BACKUP_BRANCH configure la restauration privée.
  if (process.env.BACKUP_REPO) {
    throw new Error('Ancienne synchronisation désactivée : utiliser la sauvegarde privée automatique');
  }
  if (!GITHUB_TOKEN) {
    // Pas de token : sauvegarde locale uniquement (comportement d'origine).
    const { dbBackup } = createBackup(db);
    return { file: dbBackup, github: null, skipped: 'GITHUB_TOKEN non défini' };
  }
  const { dbBackup, stamp } = createBackup(db);
  const result = await pushFile(dbBackup, `backup: ${stamp}`);
  let rotated = 0;
  if (result.ok) {
    const remotes = await listGithubBackups();
    remotes.sort((a, b) => a.name.localeCompare(b.name));
    const excess = remotes.length - BACKUP_RETENTION;
    for (let i = 0; i < excess; i++) {
      const ok = await deleteGithubBackup(remotes[i].name, remotes[i].sha);
      if (ok) rotated++;
    }
  }
  return { file: dbBackup, github: result.ok ? { path: result.path, sha: result.sha, rotated } : result };
}

module.exports = { runBackupWithSync, BACKUP_BRANCH };
