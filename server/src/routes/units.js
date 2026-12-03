const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');
const { attribuerIdentifiant, identifierDeEntite } = require('../services/identifiants');
const { scopeProfile } = require('../services/scoping');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);

router.get('/', (req, res) => {
  const db = getDb();
  // Isolement : un responsable d'unité / un caissier ne voit que sa propre unité.
  const profile=scopeProfile(req.user);
  const args = [];
  let scopeSql = '';
  if (!profile.global) {
    // Aucune unité rattachée ou fonction inconnue → aucune unité visible.
    scopeSql = profile.unitId == null ? 'WHERE 1=0' : 'WHERE u.id = ?';
    if(profile.unitId != null) args.push(profile.unitId);
  }
  const rows = db.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM drivers d WHERE d.unit_id=u.id) AS driver_count,
            (SELECT COUNT(*) FROM vehicles v WHERE v.unit_id=u.id) AS vehicle_count
     FROM units u ${scopeSql} ORDER BY CAST(u.code AS INTEGER), u.id`
  ).all(...args);
  // Ajoute l'identifiant UN géré centralement.
  const enriched = rows.map((u) => ({ ...u, identifier: identifierDeEntite(db, 'unit', u.id) || u.code }));
  const canViewManagers = require('../services/userPermissions').allowed(req.user, 'units.managers.view', db);
  res.json(canViewManagers ? enriched : enriched.map(({ chef_unit_name, ...rest }) => rest));
});

router.post('/', requireRole('administrateur'), (req, res) => {
  const { code, name, chefUnitName } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Le nom est obligatoire' });
  const db = getDb();
  try {
    // Code UN auto (si non fourni) via le pool centralisé d'identifiants.
    const info = db.prepare('INSERT INTO units (code, name, chef_unit_name) VALUES (?,?,?)')
      .run(code || '(auto)', name, chefUnitName || null);
    const unitId = info.lastInsertRowid;
    const identifier = code && String(code).trim()
      ? String(code).trim()
      : attribuerIdentifiant(db, 'unit', unitId, name);
    db.prepare('UPDATE units SET code=? WHERE id=?').run(identifier, unitId);
    audit(req.user, 'creation_unite', 'unit', unitId, { code: identifier, name, chefUnitName });
    res.status(201).json({ id: unitId, identifier });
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
