const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');
const { createBackup, listBackups, restoreBackup } = require('../services/backup');

const router = express.Router();
router.use(authenticate);

// Sauvegarde immédiate (administrateur).
router.post('/', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const { dbBackup } = createBackup(db);
  audit(req.user, 'sauvegarde_base', 'backup', null, { file: dbBackup });
  res.status(201).json({ file: dbBackup });
});

router.get('/', requireRole('administrateur', 'pdg'), (req, res) => {
  res.json(listBackups());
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
