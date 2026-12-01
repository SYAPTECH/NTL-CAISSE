const fs = require('fs');
const path = require('path');
const config = require('../config');

// Un environnement de test peut isoler ses sauvegardes sans toucher au dossier habituel.
const BACKUP_DIR = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(__dirname, '..', '..', '..', 'data', 'backups');
// Nombre maximal de sauvegardes conservées sur le serveur (rotation).
const MAX_BACKUPS = 30;

// Sauvegarde : copie atomic du fichier de base + rotation des anciennes sauvegardes.
function createBackup(db) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const dbBackup = path.join(BACKUP_DIR, `ntl-caisse-${stamp}.db`);
  // Pour garantir la cohérence, on force un checkpoint WAL puis on copie.
  db.pragma('wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(config.dbFile, dbBackup);
  rotateBackups();
  return { dbBackup, stamp, backupDir: BACKUP_DIR };
}

// Rotation : supprime les sauvegardes les plus anciennes au-delà de MAX_BACKUPS.
function rotateBackups() {
  try {
    // Ne jamais supprimer les copies nommées manuellement ou pré-restauration.
    // Seules les sauvegardes régulières horodatées de cette application tournent.
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^ntl-caisse-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/.test(f));
    if (files.length <= MAX_BACKUPS) return;
    // Tri par date de modification (plus anciennes en premier) : un tri
    // alphabétique laisserait éliminer les « ntl-caisse-* » au profit des
    // « pre-restore-* » (car 'n' < 'p'), effaçant les sauvegardes régulières.
    files.sort((a, b) =>
      fs.statSync(path.join(BACKUP_DIR, a)).mtimeMs -
      fs.statSync(path.join(BACKUP_DIR, b)).mtimeMs
    );
    const toDelete = files.slice(0, files.length - MAX_BACKUPS);
    for (const f of toDelete) {
      try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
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

function restoreBackup(name, db) {
  if (!fs.existsSync(BACKUP_DIR)) throw new Error('Dossier de sauvegardes introuvable');
  const src = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(src)) throw new Error('Fichier de sauvegarde introuvable');
  if (!/^ntl-caisse-.*\.db$/.test(name)) throw new Error('Nom de sauvegarde invalide');
  // Restauration atomique : sauvegarde préalable de l'état courant.
  const currentStamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(config.dbFile, path.join(BACKUP_DIR, `pre-restore-${currentStamp}.db`));
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  fs.copyFileSync(src, config.dbFile);
  // Réouverture de la connexion sur le fichier restauré (l'instance serveur reprend).
  require('../db/database').resetConnection();
  return { restored: name, safetyCopy: `pre-restore-${currentStamp}.db` };
}

module.exports = { createBackup, listBackups, latestBackup, restoreBackup, BACKUP_DIR };
