const express = require('express');
const { getDb } = require('../db/database');
const { genererMatricule } = require('../services/identifiants');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope } = require('../services/scoping');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);

// Liste des chauffeurs avec filtres (unité, statut, recherche)
// Les chauffeurs supprimés sont exclus des listes actives (historique conservé).
router.get('/', (req, res) => {
  const db = getDb();
  const { unitId, status, q } = req.query;
  const where = ['d.deleted_at IS NULL'];
  const args = [];
  // Isolement des données : un responsable d'unité / un caissier ne voient
  // que les chauffeurs de sa propre unité (sa caisse). Appliqué côté serveur.
  const scope = scopeClause(req.user, 'd');
  if (scope.clause) { where.push(scope.clause); args.push(...scope.args); }
  if (unitId) { where.push('d.unit_id = ?'); args.push(unitId); }
  if (status) { where.push('d.status = ?'); args.push(status); }
  if (q) {
    where.push('(d.matricule LIKE ? OR d.last_name LIKE ? OR d.first_name LIKE ? OR d.phone LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT d.*, u.name AS unit_name,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model
     FROM drivers d
     LEFT JOIN units u ON u.id = d.unit_id
     LEFT JOIN vehicles v ON v.id = d.vehicle_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY d.matricule`
  ).all(...args);
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const d = db.prepare(
    `SELECT d.*, u.name AS unit_name FROM drivers d
     LEFT JOIN units u ON u.id = d.unit_id WHERE d.id=?`
  ).get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  // Protection : un responsable d'unité / un caissier ne peut consulter
  // qu'un chauffeur de sa propre unité (sa caisse).
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  // Historique complet : affectations et historique des versements (jamais supprimé)
  const assignments = db.prepare(
    `SELECT va.*, v.registration, v.brand, v.model, v.vehicle_identifier,
            u.full_name AS done_by_name
     FROM vehicle_assignments va
     JOIN vehicles v ON v.id = va.vehicle_id
     LEFT JOIN users u ON u.id = va.done_by
     WHERE va.driver_id=? ORDER BY va.start_at DESC`
  ).all(d.id);
  const payments = db.prepare(
    `SELECT p.*, v.registration FROM payments p
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     WHERE p.driver_id=? ORDER BY p.payment_date DESC, p.payment_time DESC LIMIT 200`
  ).all(d.id);
  res.json({ ...d, assignments, payments });
});

// Création d'un chauffeur
router.post('/', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { matricule, lastName, firstName, phone, unitId, vehicleId, entryDate, dailyTargetAmount, observations } = req.body || {};
  if (!lastName || !firstName || !entryDate) {
    return res.status(400).json({ error: 'Nom, prénom et date d\'entrée obligatoires' });
  }
  // Attribution automatique d'un matricule unique si l'utilisateur ne fournit pas de matricule.
  const db = getDb();
  const matriculeFinal = matricule && String(matricule).trim()
    ? matricule
    : genererMatricule(db);
  // Un responsable d'unité ne peut créer que pour sa propre unité.
  if (req.user.role_code === 'responsable_unite' && unitId && unitId !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  // Pour un responsable d'unité, l'unité est forcée à sa propre unité (pas d'ambiguïté).
  const unitIdFinal = req.user.role_code === 'responsable_unite'
    ? req.user.unit_id
    : (unitId || null);
  try {
    const info = db.prepare(
      `INSERT INTO drivers (matricule, last_name, first_name, phone, unit_id, vehicle_id, entry_date, daily_target_amount, observations)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(matriculeFinal, lastName, firstName, phone || null, unitIdFinal, vehicleId || null,
      entryDate, dailyTargetAmount || 0, observations || null);
    // Si un véhicule est attribué, création de l'affectation historique.
    if (vehicleId) {
      db.prepare(
        `INSERT INTO vehicle_assignments (vehicle_id, driver_id, start_at, done_by, note)
         VALUES (?,?,datetime('now'),?,?)`
      ).run(vehicleId, info.lastInsertRowid, req.user.id, 'Affectation initiale');
      db.prepare(`UPDATE vehicles SET current_driver_id=?, updated_at=datetime('now') WHERE id=?`)
        .run(info.lastInsertRowid, vehicleId);
    }
    audit(req.user, 'creation_chauffeur', 'driver', info.lastInsertRowid, { matricule });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Matricule déjà utilisé' });
  }
});

// Modification
router.put('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const d = getDb().prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  const { lastName, firstName, phone, unitId, dailyTargetAmount, observations, status } = req.body || {};
  const db = getDb();
  // Protection : un responsable d'unité ne peut modifier qu'un chauffeur de sa propre unité.
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && unitId && unitId !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  // L'unité ne peut être changée que par un profil global (responsable : unité forcée).
  const unitIdFinal = req.user.role_code === 'responsable_unite'
    ? req.user.unit_id
    : (unitId !== undefined ? unitId : d.unit_id);
  db.prepare(
    `UPDATE drivers SET last_name=?, first_name=?, phone=?, unit_id=?, daily_target_amount=?, observations=?,
       status=?, updated_at=datetime('now') WHERE id=?`
  ).run(
    lastName || d.last_name, firstName || d.first_name,
    phone !== undefined ? phone : d.phone,
    unitIdFinal,
    dailyTargetAmount !== undefined ? dailyTargetAmount : d.daily_target_amount,
    observations !== undefined ? observations : d.observations,
    status || d.status, req.params.id
  );
  audit(req.user, 'modification_chauffeur', 'driver', d.id, { status, unitId });
  res.json({ ok: true });
});

// Désactivation / réactivation
router.post('/:id/:action', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  const action = req.params.action;
  if (!['desactiver', 'reactiver'].includes(action)) return res.status(400).json({ error: 'Action invalide' });
  const newStatus = action === 'desactiver' ? 'inactif' : 'actif';
  db.prepare(`UPDATE drivers SET status=?, updated_at=datetime('now') WHERE id=?`).run(newStatus, d.id);
  audit(req.user, action === 'desactiver' ? 'desactivation_chauffeur' : 'reactivation_chauffeur', 'driver', d.id);
  res.json({ ok: true, status: newStatus });
});

// Suppression logique du chauffeur (historique des versements conservé).
router.delete('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (d.deleted_at) return res.status(409).json({ error: 'Chauffeur déjà supprimé' });
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && d.unit_id !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  db.prepare(`UPDATE drivers SET deleted_at=datetime('now'), status='demissionne', updated_at=datetime('now') WHERE id=?`).run(d.id);
  // Détacher le véhicule courant (historique d'affectation conservé).
  db.prepare(`UPDATE vehicles SET current_driver_id=NULL, updated_at=datetime('now') WHERE current_driver_id=?`).run(d.id);
  audit(req.user, 'suppression_chauffeur', 'driver', d.id, { matricule: d.matricule });
  res.json({ ok: true, status: 'supprime' });
});

module.exports = router;
