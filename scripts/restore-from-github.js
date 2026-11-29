#!/usr/bin/env node
/**
 * Script de restauration de la base depuis la sauvegarde GitHub.
 * Utilisé par l'entrypoint Render après un redéploiement : le disque Render
 * gratuit est éphèmere, un redéploiement réinitialise la base. Cette routine
 * récupère automatiquement la dernière sauvegarde poussée sur la branche
 * `backups` (dossier `backups/`) et restaure la base.
 *
 * Comportement :
 *   - Si la base contient déjà des versements (paiements), rien n'est fait.
 *   - Sinon, télécharge la dernière sauvegarde .db disponible sur GitHub et
 *     restaure la base. Échoue silencieusement si aucune sauvegarde n'existe
 *     (cas d'un premier déploiement sans historique).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const REPO = 'SYAPTECH/NTL-CAISSE';
const BRANCH = 'backups';
const DIR = 'backups';

function httpsGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400) {
        // Suivi de redirection.
        return resolve(httpsGet(res.headers.location, headers));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} pour ${url}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

(async () => {
  try {
    const { getDb } = require('../server/src/db/database');
    const { restoreBackup, BACKUP_DIR } = require('../server/src/services/backup');

    const db = getDb();
    let n = 0;
    try {
      n = db.prepare('SELECT COUNT(*) AS n FROM payments').get().n;
    } catch (e) {
      n = 0; // Table absente (base vide/nouvelle) → on tente la restauration.
    }
    if (n > 0) {
      console.log('[restore-from-github] Base contient déjà des versements — rien à restaurer.');
      process.exit(0);
    }

    // Liste les fichiers de sauvegarde via l'API GitHub (dépôt public).
    const listUrl = `https://api.github.com/repos/${REPO}/contents/${DIR}?ref=${BRANCH}`;
    const headers = { 'User-Agent': 'ntl-caisse-restore', Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `token ${process.env.GITHUB_TOKEN}`;
    const listBuf = await httpsGet(listUrl, headers);
    const list = JSON.parse(listBuf.toString('utf8'));
    if (!Array.isArray(list)) {
      console.log('[restore-from-github] Aucune sauvegarde trouvée sur GitHub.');
      process.exit(0);
    }
    const dbs = list
      .filter((f) => f.name.endsWith('.db') && /^ntl-caisse-/.test(f.name))
      .sort((a, b) => (a.name < b.name ? 1 : -1));
    if (dbs.length === 0) {
      console.log('[restore-from-github] Aucune sauvegarde .db sur GitHub.');
      process.exit(0);
    }
    const latest = dbs[0];
    console.log(`[restore-from-github] Restauration de la sauvegarde GitHub : ${latest.name}`);

    // Télécharge le fichier .db via raw.githubusercontent.com (public).
    const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${DIR}/${latest.name}`;
    const buf = await httpsGet(rawUrl);
    const dest = path.join(BACKUP_DIR, latest.name);
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.writeFileSync(dest, buf);
    console.log(`[restore-from-github] Fichier téléversé (${buf.length} octets) → ${dest}`);

    // Restauration de la base.
    const result = restoreBackup(latest.name, db);
    console.log('[restore-from-github] Restauration terminée :', JSON.stringify(result));
    process.exit(0);
  } catch (e) {
    console.error('[restore-from-github] Erreur :', e.message);
    // En cas d'échec, on ne bloque pas le démarrage du serveur.
    process.exit(0);
  }
})();
