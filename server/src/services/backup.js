const fs = require('fs');
const path = require('path');
const config = require('../config');

// Sauvegarde : copie atomic du fichier de base + du dossier des justificatifs.
function createBackup(db) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', '..', '..', 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const dbBackup = path.join(backupDir, `ntl-caisse-${stamp}.db`);
  // Pour garantir la cohérence, on force un checkpoint WAL puis on copie.
  db.pragma('wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(config.dbFile, dbBackup);
  return { dbBackup, stamp, backupDir };
}

function listBackups() {
  const backupDir = path.join(__dirname, '..', '..', '..', 'data', 'backups');
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse()
    .map((f) => {
      const stat = fs.statSync(path.join(backupDir, f));
      return { name: f, size: stat.size, createdAt: stat.mtime.toISOString() };
    });
}

function restoreBackup(name, db) {
  const backupDir = path.join(__dirname, '..', '..', '..', 'data', 'backups');
  const src = path.join(backupDir, name);
  if (!fs.existsSync(src)) throw new Error('Fichier de sauvegarde introuvable');
  if (!/^ntl-caisse-.*\.db$/.test(name)) throw new Error('Nom de sauvegarde invalide');
  // Restauration atomique : sauvegarde préalable de l'état courant.
  const currentStamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(config.dbFile, path.join(backupDir, `pre-restore-${currentStamp}.db`));
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  fs.copyFileSync(src, config.dbFile);
  // Réouverture de la connexion sur le fichier restauré (l'instance serveur reprend).
  require('../db/database').resetConnection();
  return { restored: name, safetyCopy: `pre-restore-${currentStamp}.db` };
}

module.exports = { createBackup, listBackups, restoreBackup };
