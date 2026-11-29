const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = getDb();
  // Isolement : un responsable d'unité / un caissier ne voit que sa propre unité.
  const restricted = req.user.role_code === 'responsable_unite' || req.user.role_code === 'caissier';
  const args = [];
  let scopeSql = '';
  if (restricted) {
    // Aucune unité rattachée → aucune unité visible.
    scopeSql = 'WHERE u.id = ?';
    args.push(req.user.unit_id);
  }
  const rows = db.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM drivers d WHERE d.unit_id=u.id) AS driver_count,
            (SELECT COUNT(*) FROM vehicles v WHERE v.unit_id=u.id) AS vehicle_count
     FROM units u ${scopeSql} ORDER BY CAST(u.code AS INTEGER), u.id`
  ).all(...args);
  res.json(rows);
});

router.post('/', requireRole('administrateur'), (req, res) => {
  const { code, name, chefUnitName } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code et nom obligatoires' });
  const db = getDb();
  try {
    const info = db.prepare('INSERT INTO units (code, name, chef_unit_name) VALUES (?,?,?)')
      .run(code, name, chefUnitName || null);
    audit(req.user, 'creation_unite', 'unit', info.lastInsertRowid, { code, name, chefUnitName });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Unité déjà existante' });
  }
});

router.put('/:id', requireRole('administrateur'), (req, res) => {
  const { code, name, chefUnitName } = req.body || {};
  const db = getDb();
  const unit = db.prepare('SELECT id, code, name, chef_unit_name FROM units WHERE id=?').get(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unité introuvable' });
  db.prepare('UPDATE units SET code=?, name=?, chef_unit_name=? WHERE id=?')
    .run(code || unit.code, name || unit.name, chefUnitName !== undefined ? chefUnitName : unit.chef_unit_name, req.params.id);
  audit(req.user, 'modification_unite', 'unit', unit.id, { code, name, chefUnitName });
  res.json({ ok: true });
});

module.exports = router;
