const express = require('express');
const path = require('path');
const fs = require('fs');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');
const { createBackup, listBackups, latestBackup, restoreBackup, BACKUP_DIR } = require('../services/backup');
const { runBackupWithSync } = require('../services/backupSync');

const router = express.Router();

// Sauvegarde synchronisée sur GitHub (cron job Render ou administrateur).
// Sécurisé par un token partagé (X-Backup-Token) — pas d'authentification JWT
// nécessaire pour le cron. Placée AVANT authenticate (le cron n'a pas de JWT).
router.post('/sync', async (req, res) => {
  const token = req.get('X-Backup-Token');
  const expected = process.env.BACKUP_CRON_TOKEN || '';
  if (!expected || token !== expected) {
    return res.status(401).json({ error: 'Token de sauvegarde invalide' });
  }
  const db = getDb();
  try {
    const result = await runBackupWithSync(db);
    audit(null, 'sauvegarde_base_sync', 'backup', null, {
      file: result.file,
      github: result.github ? result.github.path : null,
    });
    res.status(200).json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);

// Sauvegarde immédiate (administrateur).
router.post('/', requireRole('administrateur'), async (req, res, next) => {
  try {
    const db = getDb();
    const { dbBackup } = await createBackup(db);
    audit(req.user, 'sauvegarde_base', 'backup', null, { file: dbBackup });
    res.status(201).json({ file: dbBackup });
  } catch (e) { next(e); }
});

router.get('/', requireRole('administrateur', 'pdg'), (req, res) => {
  res.json(listBackups());
});

// Dernière sauvegarde (pour synchronisation vers stockage indépendant).
router.get('/latest', requireRole('administrateur', 'pdg'), (req, res) => {
  res.json(latestBackup());
});

// Téléchargement d'une sauvegarde (administrateur — export sur son appareil).
router.get('/:name/download', requireRole('administrateur'), (req, res) => {
  const name = req.params.name;
  if (!/^(ntl-caisse|pre-restore)-.*\.db$/.test(name)) return res.status(400).json({ error: 'Nom invalide' });
  const file = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Sauvegarde introuvable' });
  res.download(file, name);
});

// Restauration (administrateur uniquement). La restauration crée une sauvegarde
// de sécurité préalable de l'état courant.
router.post('/restore', requireRole('administrateur'), (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nom de sauvegarde requis' });
  const db = getDb();
  try {
    const result = restoreBackup(name, db);
    audit(null, 'restauration_base', 'backup', null, result);
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
