const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const crypto = require('crypto');

// Un environnement de test peut isoler ses sauvegardes sans toucher au dossier habituel.
const BACKUP_DIR = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(__dirname, '..', '..', '..', 'data', 'backups');
// Snapshot SQLite cohérent, y compris les transactions déjà engagées dans WAL.
// Le fichier n'est publié qu'après vérification, sans écraser ni effacer une
// sauvegarde préexistante. Cette copie locale n'est PAS une sauvegarde indépendante.
async function createBackup(db, { timeoutMs = 30000 } = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error('Délai de sauvegarde invalide');
  fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const partial = path.join(BACKUP_DIR, `.snapshot-${crypto.randomUUID()}.partial`);
  const deadline = require('node:perf_hooks').performance.now() + timeoutMs;
  try {
    await db.backup(partial, { progress: () => {
      if (require('node:perf_hooks').performance.now() >= deadline) throw new Error('Délai de snapshot dépassé ; aucune sauvegarde publiée');
    }});
    fs.chmodSync(partial, 0o600);
    const copy = new Database(partial,{readonly:true,fileMustExist:true});
    try {
      if(copy.pragma('integrity_check',{simple:true})!=='ok') throw new Error('Intégrité SQLite du snapshot invalide');
    } finally { copy.close(); }
    let stamp,dbBackup, offset=0;
    while(true) {
      stamp = new Date(Date.now()+offset++).toISOString().replace(/[:.]/g,'-');
      dbBackup = path.join(BACKUP_DIR,`ntl-caisse-${stamp}.db`);
      try { fs.linkSync(partial,dbBackup); break; }
      catch(e){if(e.code!=='EEXIST')throw e;}
    }
    return { dbBackup, stamp, backupDir: BACKUP_DIR };
  } finally {
    // Seul notre fichier temporaire est retiré ; jamais une sauvegarde existante.
    try { fs.unlinkSync(partial); } catch(e) { if(e.code!=='ENOENT')console.error('[backup] temporaire conservé :',e.message); }
  }
}

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse()
    .map((f) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, size: stat.size, createdAt: stat.mtime.toISOString() };
    });
}

// Dernière sauvegarde régulière disponible (pour synchronisation vers stockage indépendant).
function latestBackup() {
  const list = listBackups().filter((b) => /^ntl-caisse-.*\.db$/.test(b.name));
  return list[0] || null;
}

function restoreBackup() {
  // Le remplacement à chaud n'a ni sauvegarde indépendante vérifiée, ni arrêt
  // coordonné de tous les écrivains ni procédure de récupération des fichiers.
  // Ne jamais exécuter l'ancienne copie par-dessus la base de production.
  throw Object.assign(new Error('Restauration à chaud désactivée : utiliser une procédure supervisée avec sauvegarde indépendante vérifiée'),{code:'RESTORE_UNSAFE'});
}

module.exports = { createBackup, listBackups, latestBackup, restoreBackup, BACKUP_DIR };
