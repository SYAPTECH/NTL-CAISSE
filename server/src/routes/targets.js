const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope } = require('../services/scoping');
const { audit, generateDailyCollections, resolveDailyTarget } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('targets'));

// Historique des objectifs (modifications conservées, jamais écrasées rétroactivement).
router.get('/', (req, res) => {
  const db = getDb();
  const { scopeType, scopeId } = req.query;
  const where = [];
  const args = [];
  // Isolement : les objectifs hors unité (chauffeur/véhicule d'une autre unité)
  // ne sont pas visibles par un responsable d'unité / un caissier.
  const scope = scopeClause(req.user, 'd');
  if (scope.clause === '1=0') where.push('1=0');
  else if (scope.clause) {
    where.push(`(t.scope_type = 'global' OR d.unit_id = ? OR v.unit_id = ?)`);
    args.push(...scope.args, ...scope.args);
  }
  if (scopeType) { where.push('t.scope_type = ?'); args.push(scopeType); }
  if (scopeId) { where.push('t.scope_id = ?'); args.push(scopeId); }
  const rows = db.prepare(
    `SELECT t.*, u.full_name AS created_by_name,
            d.matricule AS driver_matricule, d.last_name AS driver_name,
            v.registration AS vehicle_registration
     FROM daily_targets t
     LEFT JOIN users u ON u.id = t.created_by
     LEFT JOIN drivers d ON t.scope_type = 'driver' AND d.id = t.scope_id
     LEFT JOIN vehicles v ON t.scope_type = 'vehicle' AND v.id = t.scope_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY t.effective_date DESC, t.id DESC`
  ).all(...args);
  res.json(rows);
});

// Création d'un objectif avec date d'entrée en vigueur (historique préservé).
router.post('/', requireRole('administrateur', 'direction'), (req, res) => {
  const { scopeType, scopeId, amount, effectiveDate, endDate } = req.body || {};
  if (!['driver', 'vehicle', 'global'].includes(scopeType)) return res.status(400).json({ error: 'Type de périmètre invalide' });
  if (!amount || amount < 0) return res.status(400).json({ error: 'Montant invalide' });
  if (!effectiveDate) return res.status(400).json({ error: 'Date d\'entrée en vigueur obligatoire' });
  if ((scopeType === 'global' && scopeId) || (scopeType !== 'global' && !scopeId)) {
    return res.status(400).json({ error: 'Cohérence périmètre/identifiant invalide' });
  }
  const db = getDb();
  const info = db.prepare(
    `INSERT INTO daily_targets (scope_type, scope_id, amount, effective_date, end_date, created_by)
     VALUES (?,?,?,?,?,?)`
  ).run(scopeType, scopeId || null, amount, effectiveDate, endDate || null, req.user.id);
  audit(req.user, 'configuration_recette', 'daily_target', info.lastInsertRowid, { scopeType, scopeId, amount, effectiveDate });
  res.status(201).json({ id: info.lastInsertRowid });
});

// Desactivation d'un objectif (on ne supprime jamais l'historique).
router.post('/:id/deactivate', requireRole('administrateur', 'direction'), (req, res) => {
  const db = getDb();
  const t = db.prepare('SELECT * FROM daily_targets WHERE id=?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'Objectif introuvable' });
  db.prepare('UPDATE daily_targets SET is_active=0 WHERE id=?').run(t.id);
  audit(req.user, 'desactivation_objectif', 'daily_target', t.id);
  res.json({ ok: true });
});

// Résolution explicite de l'objectif pour un chauffeur/véhicule/date (priorité explicite).
router.get('/resolve/:driverId', (req, res) => {
  const db = getDb();
  const driver = db.prepare('SELECT * FROM drivers WHERE id=?').get(req.params.driverId);
  if (!driver) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (!inScope(req.user,driver)) return res.status(403).json({error:'Chauffeur hors de votre unité'});
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const resolved = resolveDailyTarget(db, driver.id, driver.vehicle_id, date);
  res.json({ driverId: driver.id, date, amount: resolved.amount, source: resolved.source });
});

// ---------------------------------------------------------------- échéances journalières
router.get('/collections', (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  // Isolement : un responsable d'unité / un caissier ne voit que les échéances
  // des chauffeurs de sa propre unité (sa caisse).
  const scope = scopeClause(req.user, 'd');
  const scopeSql = scope.clause ? `AND ${scope.clause}` : '';
  const rows = db.prepare(
    `SELECT c.*, d.last_name, d.first_name, d.matricule, u.name AS unit_name,
            v.registration AS vehicle_registration
     FROM daily_collections c
     JOIN drivers d ON d.id = c.driver_id
     LEFT JOIN units u ON u.id = c.unit_id
     LEFT JOIN vehicles v ON v.id = c.vehicle_id
     WHERE c.collection_date=? ${scopeSql}
     ORDER BY c.unit_id, d.matricule`
  ).all(date, ...scope.args);
  res.json(rows);
});

// Générer (ou recalculer) les échéances pour une date donnée.
router.post('/collections/generate', requireRole('administrateur', 'direction', 'responsable_unite', 'financier'), (req, res) => {
  const date = (req.body && req.body.date) || new Date().toISOString().slice(0, 10);
  const db = getDb();
  if (req.user.role_code === 'responsable_unite') {
    // Uniquement pour son unité : on génère globalement puis on filtre l'affichage côté liste.
  }
  const result = generateDailyCollections(db, date);
  audit(req.user, 'generation_echeances', 'daily_collection', null, { date, count: result.length });
  res.json({ date, generated: result.length });
});

module.exports = router;
