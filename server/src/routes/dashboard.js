const express = require('express');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');
const { scopeClause, scopeProfile, RESTRICTED_ROLES } = require('../services/scoping');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('dashboard'));
// Ces requêtes historiques utilisent des règles spécifiques de caisse : une
// fonction non reconnue ne doit jamais retomber sur le calcul global implicite.
router.use((req,res,next)=>{
  if (!scopeProfile(req.user).global && !RESTRICTED_ROLES.includes(req.user.role_code)) return res.status(403).json({error:'Périmètre de tableau de bord non défini pour cette fonction'});
  next();
});
function unitFilter(user, prefix='') {
  const profile=scopeProfile(user);
  if(profile.global)return '';
  return profile.unitId == null ? ' AND 1=0' : ` AND ${prefix}unit_id=${profile.unitId}`;
}

function dateRange(days, fromDate) {
  const d = fromDate ? new Date(fromDate) : new Date();
  const start = new Date(d);
  start.setDate(start.getDate() - days);
  return start.toISOString().slice(0, 10);
}

// Tableau de bord : indicateurs financiers + opérationnels.
router.get('/', (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const scope = req.user.role_code === 'caissier'
    ? `AND p.cashier_id = ${req.user.id}`
    : req.user.role_code === 'responsable_unite'
      ? `AND p.unit_id = ${req.user.unit_id}`
      : '';
  const scopeCash = req.user.role_code === 'caissier'
    ? `AND cr.cashier_id = ${req.user.id}`
    : req.user.role_code === 'responsable_unite'
      ? `AND cr.cashier_id IN (SELECT id FROM users WHERE unit_id = ${req.user.unit_id})`
      : '';

  const fin = db.prepare(
    `SELECT
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS recettes_validees,
      COALESCE(SUM(CASE WHEN p.status IN ('enregistre','valide_caissier','en_attente_validation','hors_ligne') THEN p.amount END),0) AS recettes_enregistrees,
      COALESCE(SUM(CASE WHEN p.status='en_attente_validation' THEN p.amount END),0) AS recettes_en_attente,
      COALESCE(SUM(CASE WHEN p.status='rejete' THEN p.amount END),0) AS recettes_rejetees,
      COALESCE(SUM(CASE WHEN p.payment_method='especes' AND p.status='valide' THEN p.amount END),0) AS total_especes,
      COALESCE(SUM(CASE WHEN p.payment_method='wave' AND p.status='valide' THEN p.amount END),0) AS total_wave,
      COALESCE(SUM(CASE WHEN p.payment_method='orange_money' AND p.status='valide' THEN p.amount END),0) AS total_orange,
      COALESCE(SUM(CASE WHEN p.payment_method='autre_mobile' AND p.status='valide' THEN p.amount END),0) AS total_autre_mobile
    FROM payments p WHERE p.payment_date=? ${scope}`
  ).get(today);

  // Recettes attendues du jour (échéances). daily_collections n'a pas les
  // colonnes de payments : on filtre par unité via les chauffeurs de l'unité.
  const scopeColl = req.user.role_code === 'responsable_unite'
    ? `AND c.driver_id IN (SELECT id FROM drivers WHERE unit_id=${req.user.unit_id})`
    : req.user.role_code === 'caissier'
      ? `AND c.driver_id IN (SELECT driver_id FROM payments WHERE cashier_id=${req.user.id})`
      : '';
  const attendues = db.prepare(
    `SELECT COALESCE(SUM(c.target_amount),0) AS total FROM daily_collections c
     WHERE c.collection_date=? AND c.status != 'inactif' ${scopeColl}`
  ).get(today).total || 0;
  const resteACollecter = Math.max(0, attendues - fin.recettes_enregistrees);

  const unitScope=unitFilter(req.user);
  const restScope=scopeProfile(req.user).global ? '' : `AND driver_id IN (SELECT id FROM drivers WHERE 1=1 ${unitScope})`;
  const op = db.prepare(
    `SELECT
      (SELECT COUNT(*) FROM drivers WHERE status='actif' ${unitScope}) AS chauffeurs_actifs,
      (SELECT COUNT(*) FROM vehicles WHERE status='en_service' ${unitScope}) AS vehicules_actifs,
      (SELECT COUNT(*) FROM payments p WHERE p.payment_date=? ${scope}) AS versements_jour,
      (SELECT COUNT(*) FROM daily_collections WHERE collection_date=? AND status='encaisse' ${unitScope}) AS chauffeurs_a_jour,
      (SELECT COUNT(*) FROM daily_collections WHERE collection_date=? AND status IN ('attendu','partiel','retard') ${unitScope}) AS chauffeurs_retard,
      (SELECT COUNT(*) FROM vehicles WHERE status IN ('immobilise','hors_service','maintenance') ${unitScope}) AS vehicules_immobilises,
      (SELECT COUNT(*) FROM driver_rest_days WHERE status='en_attente' ${restScope}) AS demandes_repos
    `
  ).get(today, today, today);

  // Caisses non clôturées
  const caissesOuvertes = db.prepare(
    `SELECT COUNT(*) AS v FROM cash_sessions s
     JOIN cash_registers cr ON cr.id=s.cash_register_id
     WHERE s.status='ouverte' AND s.session_date <= ? ${scopeCash}`
  ).get(today).v;

  res.json({
    date: today,
    financiers: { ...fin, recettes_attendues: attendues, reste_a_collecter: resteACollecter },
    operatoires: { ...op, caisses_ouvertes: caissesOuvertes },
  });
});

// Comparaison / classement des caissiers (critère : recettes validées / objectif du jour).
router.get('/cashiers', (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  // Isolement : un caissier ne voit que sa propre ligne ; un responsable d'unité
  // ne voit que les caissiers de sa propre unité.
  const scopeSql = req.user.role_code === 'caissier'
    ? `AND u.id = ${req.user.id}`
    : req.user.role_code === 'responsable_unite'
      ? `AND u.unit_id = ${req.user.unit_id}`
      : '';
  const rows = db.prepare(
    `SELECT u.id, u.full_name, u.username,
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS valide,
      COALESCE(SUM(CASE WHEN p.status!='valide' AND p.status!='rejete' AND p.status!='annule' THEN p.amount END),0) AS en_cours,
      COUNT(p.id) AS nb_versements,
      (SELECT COALESCE(SUM(c.target_amount),0) FROM daily_collections c WHERE c.collection_date=? ${unitFilter(req.user,'c.')}) AS objectif_total
     FROM users u
     LEFT JOIN payments p ON p.cashier_id=u.id AND p.payment_date=?
     JOIN roles rr ON rr.id = u.role_id
     WHERE rr.code='caissier' AND u.is_active=1 ${scopeSql}
     GROUP BY u.id ORDER BY valide DESC`
  ).all(date, date);
  res.json(rows.map((r) => ({
    ...r,
    // Performance relative : valide / (objectif total / nombre de caissiers)
    performance: r.objectif_total > 0 ? Math.round((r.valide / (r.objectif_total / Math.max(1, rows.length))) * 100) : null,
  })));
});

// Comparaison des unités.
router.get('/units', (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  // Isolement : un responsable d'unité / un caissier ne voit que sa propre unité.
  const prof = scopeProfile(req.user);
  const scopeSql = prof.global ? '' : (prof.unitId != null ? 'WHERE u.id = ?' : 'WHERE 1=0');
  const unitArgs = (!prof.global && prof.unitId != null) ? [prof.unitId] : [];
  const rows = db.prepare(
    `SELECT u.id, u.name,
      (SELECT COUNT(*) FROM drivers d WHERE d.unit_id=u.id AND d.status='actif') AS chauffeurs,
      (SELECT COUNT(*) FROM vehicles v WHERE v.unit_id=u.id AND v.status='en_service') AS vehicules,
      COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.payment_date=? AND p.unit_id=u.id AND p.status='valide'),0) AS valide,
      COALESCE((SELECT SUM(c.target_amount) FROM daily_collections c WHERE c.collection_date=? AND c.unit_id=u.id AND c.status!='inactif'),0) AS attendu
     FROM units u ${scopeSql} ORDER BY valide DESC`
  ).all(date, date, ...unitArgs);
  res.json(rows.map((r) => ({ ...r, taux: r.attendu > 0 ? Math.round((r.valide / r.attendu) * 100) : null })));
});

// Performance des véhicules.
router.get('/vehicles', (req, res) => {
  const db = getDb();
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  // Isolement : un responsable d'unité / un caissier ne voit que les véhicules de sa propre unité (sa caisse).
  const scope = scopeClause(req.user, 'v');
  const scopeSql = scope.clause ? `WHERE ${scope.clause}` : '';
  const rows = db.prepare(
    `SELECT v.id, v.registration, v.brand, v.model, v.status,
      d.last_name AS driver_last_name, d.first_name AS driver_first_name,
      COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.payment_date=? AND p.vehicle_id=v.id AND p.status='valide'),0) AS valide,
      COALESCE((SELECT SUM(c.target_amount) FROM daily_collections c WHERE c.collection_date=? AND c.vehicle_id=v.id AND c.status!='inactif'),0) AS attendu
     FROM vehicles v
     LEFT JOIN drivers d ON d.id = v.current_driver_id
     ${scopeSql}
     ORDER BY valide DESC LIMIT 100`
  ).all(date, date, ...scope.args);
  res.json(rows.map((r) => ({ ...r, taux: r.attendu > 0 ? Math.round((r.valide / r.attendu) * 100) : null })));
});

// Évolutions hebdomadaire / mensuelle (recettes validées agrégées par jour).
router.get('/evolution', (req, res) => {
  const db = getDb();
  const scope = req.user.role_code === 'caissier'
    ? `AND p.cashier_id = ${req.user.id}`
    : req.user.role_code === 'responsable_unite'
      ? `AND p.unit_id = ${req.user.unit_id}`
      : '';
  // Filtre pour daily_collections : pas de cashier_id ; on filtre par unité
  // (responsable) ou par les chauffeurs servis (caissier).
  const scopeColl = req.user.role_code === 'responsable_unite'
    ? `AND c.unit_id = ${req.user.unit_id}`
    : req.user.role_code === 'caissier'
      ? `AND c.driver_id IN (SELECT driver_id FROM payments WHERE cashier_id=${req.user.id})`
      : '';
  const from = dateRange(parseInt(req.query.days || '29', 10));
  const rows = db.prepare(
    `SELECT p.payment_date AS date,
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS valide,
      COALESCE(SUM(CASE WHEN p.status!='rejete' AND p.status!='annule' THEN p.amount END),0) AS enregistree,
      (SELECT COALESCE(SUM(c.target_amount),0) FROM daily_collections c WHERE c.collection_date=p.payment_date ${scopeColl}) AS attendu
     FROM payments p WHERE p.payment_date >= ? ${scope}
     GROUP BY p.payment_date ORDER BY p.payment_date`
  ).all(from);
  res.json({ from, to: new Date().toISOString().slice(0, 10), rows });
});

module.exports = router;
