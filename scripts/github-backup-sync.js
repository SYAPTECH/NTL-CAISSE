#!/usr/bin/env node
/**
 * NTL GESTION CAISSE — Script de sauvegarde de la base sur GitHub.
 *
 * Utilisé par le workflow GitHub Actions (.github/workflows/backup-db.yml)
 * pour sauvegarder la base SQLite de l'app Render (disque éphémère) sur la
 * branche `backups` du repo GitHub, afin que les données survivent aux
 * déploiements.
 *
 * Étapes :
 *   1. Connexion admin à l'app Render (NTL_BASE_URL / NTL_ADMIN_USER / NTL_ADMIN_PASS).
 *   2. Création d'une sauvegarde via POST /api/backups.
 *   3. Téléchargement du fichier .db.
 *   4. Push sur la branche `backups` via l'API GitHub (GITHUB_TOKEN, GITHUB_REPOSITORY).
 *   5. Rotation : conserve uniquement les N dernières sauvegardes (BACKUP_RETENTION).
 *
 * Variables d'environnement :
 *   NTL_BASE_URL      → URL de l'app Render (https://ntl-caisse.onrender.com)
 *   NTL_ADMIN_USER    → compte admin
 *   NTL_ADMIN_PASS    → mot de passe admin (secret)
 *   BACKUP_RETENTION  → nombre de sauvegardes à conserver (défaut 30)
 *   GITHUB_TOKEN      → token automatique fourni par GitHub Actions
 *   GITHUB_REPOSITORY → owner/repo (fourni par GitHub Actions)
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const BASE = process.env.NTL_BASE_URL || 'https://ntl-caisse.onrender.com';
const ADMIN_USER = process.env.NTL_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.NTL_ADMIN_PASS || '';
const RETENTION = parseInt(process.env.BACKUP_RETENTION || '30', 10);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPOSITORY || '';

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function error(msg) {
  console.error(`::error::${msg}`);
  process.exit(1);
}

/** Requête HTTP(S) retournant une Promise { status, body }. */
function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : require('http');
    const body = opts.body ? JSON.stringify(opts.body) : null;
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method: opts.method || 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'ntl-caisse-backup-sync',
          ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...(opts.headers || {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/** Télécharge un fichier en binaire → Buffer. */
function download(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        port: 443,
        path: u.pathname + u.search,
        method: 'GET',
        headers,
      },
      (res) => {
        if (res.statusCode >= 400) {
          reject(new Error(`Download HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  if (!GITHUB_TOKEN || !REPO) error('GITHUB_TOKEN et GITHUB_REPOSITORY requis');
  if (!ADMIN_PASS) error('NTL_ADMIN_PASS requis');

  // 1. Connexion admin.
  log("Connexion admin à l'app Render...");
  const login = await request(`${BASE}/api/auth/login`, {
    method: 'POST',
    body: { username: ADMIN_USER, password: ADMIN_PASS },
  });
  if (login.status !== 200) error(`Login échoué (HTTP ${login.status}) : ${login.body.slice(0, 200)}`);
  const token = JSON.parse(login.body).accessToken;
  if (!token) error('Login échoué : pas de accessToken');
  log('✅ Login admin réussi');

  // 2. Création de la sauvegarde.
  log('Création de la sauvegarde via POST /api/backups...');
  const backupResp = await request(`${BASE}/api/backups`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: {},
  });
  if (backupResp.status !== 200 && backupResp.status !== 201) error(`Backup échoué (HTTP ${backupResp.status}) : ${backupResp.body.slice(0, 200)}`);
  const backupFile = JSON.parse(backupResp.body).file;
  if (!backupFile) error('Backup échoué : pas de fichier retourné');
  const basename = path.basename(backupFile);
  log(`Backup créé : ${basename}`);

  // 3. Téléchargement du fichier .db.
  log('Téléchargement du fichier .db...');
  const buf = await download(`${BASE}/api/backups/${basename}/download`, {
    Authorization: `Bearer ${token}`,
  });
  if (!buf || buf.length === 0) error('Téléchargement du backup échoué (fichier vide)');
  log(`Fichier téléchargé : ${(buf.length / 1024).toFixed(1)} KB`);

  // 4. Push sur la branche `backups` via l'API GitHub.
  log(`Push sur la branche 'backups' (${REPO})...`);
  const b64 = buf.toString('base64');
  // Vérifie si le fichier existe déjà (récupère le SHA pour update).
  let sha = '';
  const getResp = await request(
    `https://api.github.com/repos/${REPO}/contents/backups/${basename}?ref=backups`,
    { headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } }
  );
  if (getResp.status === 200) {
    sha = JSON.parse(getResp.body).sha;
    log(`Fichier existant (SHA ${sha}) → mise à jour`);
  }
  const putBody = {
    message: `backup: ${basename}`,
    content: b64,
    branch: 'backups',
  };
  if (sha) putBody.sha = sha;
  const putResp = await request(
    `https://api.github.com/repos/${REPO}/contents/backups/${basename}`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
      body: putBody,
    }
  );
  if (putResp.status !== 201 && putResp.status !== 200) {
    error(`Push GitHub échoué (HTTP ${putResp.status}) : ${putResp.body.slice(0, 300)}`);
  }
  log('✅ Push GitHub réussi');

  // 5. Rotation : conserve les RETENTION dernières sauvegardes.
  log(`Rotation : conservation des ${RETENTION} dernières sauvegardes...`);
  const listResp = await request(
    `https://api.github.com/repos/${REPO}/contents/backups?ref=backups`,
    { headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } }
  );
  if (listResp.status === 200 && Array.isArray(JSON.parse(listResp.body))) {
    const files = JSON.parse(listResp.body).filter((f) => f.name && f.name.endsWith('.db'));
    files.sort((a, b) => (a.name < b.name ? -1 : 1));
    const excess = files.length - RETENTION;
    for (let i = 0; i < Math.max(0, excess); i++) {
      const f = files[i];
      const delResp = await request(
        `https://api.github.com/repos/${REPO}/contents/backups/${f.name}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${GITHUB_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: { message: `delete old backup ${f.name}`, branch: 'backups', sha: f.sha },
        }
      );
      if (delResp.status === 204 || delResp.status === 200) {
        log(`Supprimé (rotation) : ${f.name}`);
      }
    }
  }

  log('✅ Sauvegarde synchronisée sur GitHub (branche backups).');
}

main().catch((e) => error(e.message || String(e)));
