const express = require('express');
const config = require('../config');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');
const { scopeProfile } = require('../services/scoping');
const { reportPdf } = require('../services/pdf');
const { buildWorkbook, workbookBuffer } = require('../services/excel');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('reports'));

// Définitions des rapports : chaque type a une requête SQL + des colonnes.
const REPORT_TYPES = {
  journalier_general: {
    title: 'Rapport journalier général',
    desc: 'Toutes les opérations du jour',
    columns: [
      { key: 'receipt_number', header: 'Reçu', width: 18 },
      { key: 'payment_date', header: 'Date', width: 12 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'vehicle', header: 'Véhicule', width: 20 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'method', header: "Méthode de versement", width: 14 },
      { key: 'cashier', header: 'Caissier', width: 18 },
      { key: 'status', header: 'Statut', width: 22 },
    ],
    scope: `AND p.payment_date = ?`,
    query: `SELECT p.receipt_number, p.payment_date, p.payment_time,
      d.last_name || ' ' || d.first_name AS driver,
      COALESCE(v.registration,'—') AS vehicle,
      p.amount, p.payment_method AS method,
      c.full_name AS cashier, p.status
      FROM payments p
      JOIN drivers d ON d.id=p.driver_id
      LEFT JOIN vehicles v ON v.id=p.vehicle_id
      JOIN users c ON c.id=p.cashier_id
      WHERE 1=1`,
  },
  journalier_caissier: {
    title: 'Rapport journalier par caissier',
    desc: 'Opérations par caissier',
    columns: [
      { key: 'cashier', header: 'Caissier', width: 20 },
      { key: 'receipt_number', header: 'Reçu', width: 18 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'method', header: "Méthode de versement", width: 14 },
      { key: 'status', header: 'Statut', width: 22 },
    ],
    scope: `AND p.payment_date = ?`,
    query: `SELECT c.full_name AS cashier, p.receipt_number,
      d.last_name || ' ' || d.first_name AS driver, p.amount, p.payment_method AS method, p.status
      FROM payments p JOIN drivers d ON d.id=p.driver_id JOIN users c ON c.id=p.cashier_id
      WHERE 1=1`,
  },
  journalier_unite: {
    title: 'Rapport journalier par unité',
    desc: 'Opérations par unité',
    columns: [
      { key: 'unit', header: 'Unité', width: 20 },
      { key: 'receipt_number', header: 'Reçu', width: 18 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'method', header: "Méthode de versement", width: 14 },
      { key: 'status', header: 'Statut', width: 22 },
    ],
    scope: `AND p.payment_date = ?`,
    query: `SELECT COALESCE(u.name,'—') AS unit, p.receipt_number,
      d.last_name || ' ' || d.first_name AS driver, p.amount, p.payment_method AS method, p.status
      FROM payments p JOIN drivers d ON d.id=p.driver_id
      LEFT JOIN units u ON u.id=p.unit_id WHERE 1=1`,
  },
  par_chauffeur: {
    title: 'Rapport par chauffeur',
    desc: 'Historique des versements par chauffeur',
    columns: [
      { key: 'matricule', header: 'Matricule', width: 14 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'date', header: 'Date', width: 12 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'method', header: "Méthode de versement", width: 14 },
      { key: 'status', header: 'Statut', width: 22 },
    ],
    scope: `AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT d.matricule, d.last_name || ' ' || d.first_name AS driver,
      p.payment_date AS date, p.amount, p.payment_method AS method, p.status
      FROM payments p JOIN drivers d ON d.id=p.driver_id WHERE 1=1`,
  },
  par_vehicule: {
    title: 'Rapport par véhicule',
    desc: 'Historique des versements par véhicule',
    columns: [
      { key: 'registration', header: 'Immatriculation', width: 16 },
      { key: 'vehicle', header: 'Véhicule', width: 22 },
      { key: 'date', header: 'Date', width: 12 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'status', header: 'Statut', width: 22 },
    ],
    scope: `AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT v.registration, v.brand || ' ' || v.model AS vehicle,
      p.payment_date AS date, p.amount, p.status
      FROM payments p JOIN vehicles v ON v.id=p.vehicle_id WHERE 1=1`,
  },
  par_moyen_paiement: {
    title: 'Rapport par moyen de paiement',
    desc: 'Récapitulation par mode de paiement',
    columns: [
      { key: 'method', header: "Méthode de versement", width: 18 },
      { key: 'nb', header: 'Nombre', width: 10 },
      { key: 'enregistre', header: 'Enregistré (FCFA)', width: 18 },
      { key: 'valide', header: 'Validé (FCFA)', width: 18 },
      { key: 'rejete', header: 'Rejeté (FCFA)', width: 18 },
    ],
    scope: `AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT p.payment_method AS method, COUNT(*) AS nb,
      COALESCE(SUM(CASE WHEN p.status!='rejete' AND p.status!='annule' THEN p.amount END),0) AS enregistre,
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS valide,
      COALESCE(SUM(CASE WHEN p.status='rejete' THEN p.amount END),0) AS rejete
      FROM payments p WHERE 1=1 GROUP BY p.payment_method`,
  },
  clotures: {
    title: 'Rapport des clôtures',
    desc: 'Clôtures de caisse',
    columns: [
      { key: 'date', header: 'Date', width: 12 },
      { key: 'cashier', header: 'Caissier', width: 20 },
      { key: 'expected', header: 'Espèces théoriques', width: 18 },
      { key: 'counted', header: 'Espèces comptées', width: 18 },
      { key: 'electronic', header: 'Electronique', width: 16 },
      { key: 'difference', header: 'Écart', width: 12 },
      { key: 'status', header: 'Statut', width: 14 },
    ],
    scope: `AND s.session_date BETWEEN ? AND ?`,
    query: `SELECT s.session_date AS date, u.full_name AS cashier,
      cl.expected_cash AS expected, cl.counted_cash AS counted,
      cl.electronic_total AS electronic, cl.difference, cl.closure_status AS status
      FROM cash_closures cl
      JOIN cash_sessions s ON s.id=cl.cash_session_id
      JOIN cash_registers cr ON cr.id=s.cash_register_id
      JOIN users u ON u.id=cr.cashier_id WHERE 1=1`,
  },
  ecarts: {
    title: 'Rapport des écarts',
    desc: 'Écarts de caisse',
    columns: [
      { key: 'date', header: 'Date', width: 12 },
      { key: 'cashier', header: 'Caissier', width: 20 },
      { key: 'expected', header: 'Théorique', width: 14 },
      { key: 'counted', header: 'Compté', width: 14 },
      { key: 'difference', header: 'Écart (FCFA)', width: 14 },
    ],
    scope: `AND s.session_date BETWEEN ? AND ?`,
    query: `SELECT s.session_date AS date, u.full_name AS cashier,
      cl.expected_cash AS expected, cl.counted_cash AS counted, cl.difference
      FROM cash_closures cl
      JOIN cash_sessions s ON s.id=cl.cash_session_id
      JOIN cash_registers cr ON cr.id=s.cash_register_id
      JOIN users u ON u.id=cr.cashier_id
      WHERE cl.difference != 0`,
  },
  attente_validation: {
    title: 'Rapport des versements en attente',
    desc: 'Versements en attente de validation financière',
    columns: [
      { key: 'receipt_number', header: 'Reçu', width: 18 },
      { key: 'date', header: 'Date', width: 12 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'method', header: "Méthode de versement", width: 14 },
    ],
    scope: `AND p.status IN ('enregistre','valide_caissier','en_attente_validation','hors_ligne') AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT p.receipt_number, p.payment_date AS date,
      d.last_name || ' ' || d.first_name AS driver, p.amount, p.payment_method AS method
      FROM payments p JOIN drivers d ON d.id=p.driver_id WHERE 1=1`,
  },
  retards: {
    title: 'Rapport des retards',
    desc: 'Retards et absences de versement',
    columns: [
      { key: 'date', header: 'Date', width: 12 },
      { key: 'matricule', header: 'Matricule', width: 14 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'target', header: 'Objectif (FCFA)', width: 16 },
      { key: 'collected', header: 'Encassé (FCFA)', width: 16 },
      { key: 'status', header: 'Statut', width: 12 },
    ],
    scope: `AND c.collection_date BETWEEN ? AND ? AND c.status IN ('attendu','partiel','retard')`,
    query: `SELECT c.collection_date AS date, d.matricule,
      d.last_name || ' ' || d.first_name AS driver,
      c.target_amount AS target, c.collected_amount AS collected, c.status
      FROM daily_collections c JOIN drivers d ON d.id=c.driver_id WHERE 1=1`,
  },
  hebdo: {
    title: 'Rapport hebdomadaire',
    desc: 'Agrégat hebdomadaire des recettes',
    columns: [
      { key: 'date', header: 'Date', width: 12 },
      { key: 'attendu', header: 'Attendu (FCFA)', width: 16 },
      { key: 'enregistre', header: 'Enregistré (FCFA)', width: 18 },
      { key: 'valide', header: 'Validé (FCFA)', width: 16 },
    ],
    scope: `AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT p.payment_date AS date,
      COALESCE((SELECT SUM(c.target_amount) FROM daily_collections c WHERE c.collection_date=p.payment_date),0) AS attendu,
      COALESCE(SUM(CASE WHEN p.status!='rejete' AND p.status!='annule' THEN p.amount END),0) AS enregistre,
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS valide
      FROM payments p WHERE 1=1 GROUP BY p.payment_date`,
  },
  mensuel: {
    title: 'Rapport mensuel',
    desc: 'Agrégat mensuel des recettes',
    columns: [
      { key: 'month', header: 'Mois', width: 12 },
      { key: 'attendu', header: 'Attendu (FCFA)', width: 16 },
      { key: 'enregistre', header: 'Enregistré (FCFA)', width: 18 },
      { key: 'valide', header: 'Validé (FCFA)', width: 16 },
      { key: 'nb', header: 'Opérations', width: 12 },
    ],
    scope: `AND substr(p.payment_date,1,7) BETWEEN ? AND ?`,
    query: `SELECT substr(p.payment_date,1,7) AS month,
      COALESCE((SELECT SUM(c.target_amount) FROM daily_collections c WHERE substr(c.collection_date,1,7)=substr(p.payment_date,1,7)),0) AS attendu,
      COALESCE(SUM(CASE WHEN p.status!='rejete' AND p.status!='annule' THEN p.amount END),0) AS enregistre,
      COALESCE(SUM(CASE WHEN p.status='valide' THEN p.amount END),0) AS valide,
      COUNT(*) AS nb
      FROM payments p WHERE 1=1 GROUP BY substr(p.payment_date,1,7)`,
  },
  annulations: {
    title: 'Rapport des annulations et régularisations',
    desc: 'Opérations annulées, rejetées et régularisées',
    columns: [
      { key: 'receipt_number', header: 'Reçu', width: 18 },
      { key: 'date', header: 'Date', width: 12 },
      { key: 'driver', header: 'Chauffeur', width: 22 },
      { key: 'amount', header: 'Montant (FCFA)', width: 15 },
      { key: 'status', header: 'Statut', width: 12 },
      { key: 'reason', header: 'Motif', width: 40 },
    ],
    scope: `AND p.payment_date BETWEEN ? AND ?`,
    query: `SELECT p.receipt_number, p.payment_date AS date,
      d.last_name || ' ' || d.first_name AS driver, p.amount, p.status,
      COALESCE(p.reject_reason, p.note, '—') AS reason
      FROM payments p JOIN drivers d ON d.id=p.driver_id
      WHERE p.status IN ('rejete','annule')`,
  },
};


// Bind exactly the arguments the SQL requires (count of '?' placeholders).
function bindArgs(sql, args) {
  const count = sql.split('?').length - 1;
  return args.slice(0, count);
}

router.get('/types', (req, res) => {
  res.json(Object.entries(REPORT_TYPES).map(([code, v]) => ({ code, title: v.title, desc: v.desc })));
});

// Calcul des paramètres de période selon le type.
function periodParams(req, type) {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  if (req.query.date) {
    if (type === 'mensuel') return [String(req.query.date).slice(0,7), String(req.query.date).slice(0,7)];
    if (type === 'journalier_general' || type === 'journalier_caissier' || type === 'journalier_unite') {
      return [req.query.date];
    }
    return [req.query.date, req.query.date];
  }
  if (['par_chauffeur', 'par_vehicule', 'par_moyen_paiement', 'clotures', 'ecarts', 'attente_validation', 'retards', 'hebdo'].includes(type)) {
    return [today.slice(0, 10), today];
  }
  if (type === 'mensuel') {
    const m = today.slice(0, 7);
    return [m, m];
  }
  return [today.slice(0, 10), today];
}

// Chaque rapport utilise ses propres alias. Ne jamais placer les filtres après
// GROUP BY : ils doivent s'appliquer aux lignes avant toute agrégation/export.
function reportScope(user,type) {
  const profile=scopeProfile(user);
  if(profile.global)return {main:'',collection:''};
  const id=Number(user.id),unit=profile.unitId;
  if (!Number.isSafeInteger(id) || unit == null || !['caissier','responsable_unite'].includes(user.role_code)) return {main:' AND 1=0',collection:' AND 1=0'};
  const cashier=user.role_code==='caissier';
  const collection=cashier ? ` AND c.unit_id=${unit} AND c.driver_id IN (SELECT driver_id FROM payments WHERE cashier_id=${id})` : ` AND c.unit_id=${unit}`;
  if(['clotures','ecarts'].includes(type)) return {main:cashier ? ` AND cr.cashier_id=${id}` : ` AND u.unit_id=${unit}`,collection};
  if(type==='retards')return {main:collection,collection};
  return {main:cashier ? ` AND p.cashier_id=${id}` : ` AND p.unit_id=${unit}`,collection};
}
function reportSql(def,type,user){
  const {main,collection}=reportScope(user,type);
  let query=def.query;
  if(type==='hebdo')query=query.replace('c.collection_date=p.payment_date)',`c.collection_date=p.payment_date${collection})`);
  if(type==='mensuel')query=query.replace('substr(c.collection_date,1,7)=substr(p.payment_date,1,7))',`substr(c.collection_date,1,7)=substr(p.payment_date,1,7)${collection})`);
  const index=query.lastIndexOf(' GROUP BY ');
  const head=index<0?query:query.slice(0,index), tail=index<0?'':query.slice(index);
  return `${head} ${def.scope} ${main}${tail}`;
}

router.get('/:type', async (req, res) => {
  const def = REPORT_TYPES[req.params.type];
  if (!def) return res.status(404).json({ error: 'Type de rapport inconnu' });
  const db = getDb();
  const [a, b] = periodParams(req, req.params.type);
  const sql=reportSql(def,req.params.type,req.user);
  const rows = db.prepare(sql).all(...bindArgs(sql, [a, b]));
  res.json({ type: req.params.type, title: def.title, columns: def.columns, rows });
});

router.get('/:type/pdf', (req, res) => {
  const def = REPORT_TYPES[req.params.type];
  if (!def) return res.status(404).json({ error: 'Type de rapport inconnu' });
  const db = getDb();
  const [a, b] = periodParams(req, req.params.type);
  const sql=reportSql(def,req.params.type,req.user);
  const rows = db.prepare(sql).all(...bindArgs(sql, [a, b]));
  const periodLabel = (b && b !== a) ? `${a} → ${b}` : String(a || '—');
  const doc = reportPdf(def.title, def.columns, rows,
    `Période : ${periodLabel} — Généré le ${new Date().toISOString().slice(0, 10)}`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="rapport-${req.params.type}.pdf"`);
  doc.pipe(res);
  doc.end();
});

router.get('/:type/xlsx', async (req, res) => {
  const def = REPORT_TYPES[req.params.type];
  if (!def) return res.status(404).json({ error: 'Type de rapport inconnu' });
  const db = getDb();
  const [a, b] = periodParams(req, req.params.type);
  const sql=reportSql(def,req.params.type,req.user);
  const rows = db.prepare(sql).all(...bindArgs(sql, [a, b]));
  const wb = await buildWorkbook(def.title, def.columns, rows);
  const buf = await workbookBuffer(wb);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="rapport-${req.params.type}.xlsx"`);
  res.send(Buffer.from(buf));
});

module.exports = router;
