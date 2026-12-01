/**
 * NTL GESTION CAISSE — Routes des charges sur versements.
 *
 * Droits d'accès par unité (appliqués côté serveur) :
 *  - responsable_unite / caissier : seules les charges de sa propre unité.
 *  - administrateur / direction / financier / pdg : toutes les charges.
 */
const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeProfile } = require('../services/scoping');
const { audit } = require('../services/businessRules');
const charges = require('../services/charges');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);

// Catégories disponibles (liste déroulante).
router.get('/categories', (req, res) => {
  res.json({ categories: charges.CATEGORIES, labels: charges.CATEGORY_LABEL });
});

// Agrégats (dashboard) : totaux par catégorie, par unité, grand total.
router.get('/agreges', (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const opts = { ...req.query };
  if (!p.global && p.unitId != null) opts.unitId = p.unitId;
  res.json(charges.agreges(db, opts));
});

// Liste des charges avec filtres (isolement par unité).
router.get('/', (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const opts = { ...req.query };
  if (!p.global && p.unitId != null) opts.unitId = p.unitId;
  // Caissier : limite à sa caisse.
  if (req.user.role_code === 'caissier' && req.user.unit_id != null) {
    opts.unitId = req.user.unit_id;
  }
  res.json({ charges: charges.lister(db, opts) });
});

// Charges d'un versement donné.
router.get('/par-versement/:paymentId', (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const pay = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.paymentId);
  if (!pay) return res.status(404).json({ error: 'Versement introuvable' });
  // Isolement : un responsable/caissier ne peut voir que sa propre unité.
  if (!p.global) {
    if (p.unitId == null || Number(pay.unit_id) !== p.unitId) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
  }
  res.json({ charges: charges.parVersement(db, req.params.paymentId), total: charges.totalVersement(db, req.params.paymentId) });
});

// Ajout d'une charge (caissier / administrateur / direction / financier).
router.post('/', requireRole('caissier', 'administrateur', 'direction', 'financier'), (req, res) => {
  const { paymentId, category, amount, observation } = req.body || {};
  if (!paymentId || !category || amount === undefined) {
    return res.status(400).json({ error: 'paymentId, catégorie et montant obligatoires' });
  }
  const db = getDb();
  const p = scopeProfile(req.user);
  const pay = db.prepare('SELECT * FROM payments WHERE id=?').get(paymentId);
  if (!pay) return res.status(404).json({ error: 'Versement introuvable' });
  // Isolement : le versement doit être dans le périmètre de l'utilisateur.
  if (!p.global) {
    if (p.unitId == null || Number(pay.unit_id) !== p.unitId) {
      return res.status(403).json({ error: 'Accès refusé — versement hors de votre périmètre' });
    }
  }
  // Un caissier ne peut ajouter une charge que sur un versement de sa caisse.
  if (req.user.role_code === 'caissier' && pay.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé — ce versement n\'est pas de votre caisse' });
  }
  try {
    const result = charges.ajouter(db, paymentId, category, amount, observation, req.user.id);
    audit(req.user, 'ajout_charge', 'payment_charge', result.id, { paymentId, category, amount });
    res.status(201).json({ ok: true, charge: result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Suppression d'une charge (avant validation définitive).
router.delete('/:id', requireRole('caissier', 'administrateur', 'direction', 'financier'), (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const ch = db.prepare(
    `SELECT ch.*, pay.unit_id, pay.cashier_id FROM payment_charges ch
     JOIN payments pay ON pay.id = ch.payment_id WHERE ch.id=?`
  ).get(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Charge introuvable' });
  if (!p.global) {
    if (p.unitId == null || Number(ch.unit_id) !== p.unitId) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
  }
  if (req.user.role_code === 'caissier' && ch.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  try {
    const removed = charges.supprimer(db, req.params.id, req.user.id);
    audit(req.user, 'suppression_charge', 'payment_charge', req.params.id, { paymentId: ch.payment_id });
    res.json({ ok: true, supprimee: removed });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---------------------------------------------------------------- Exports PDF / Excel des charges
// Filtres : vehicleId, matricule, chauffeur, unitId, categorie, periode (from/to).
function buildFilters(req) {
  const opts = { ...req.query };
  const p = scopeProfile(req.user);
  if (!p.global && p.unitId != null) opts.unitId = p.unitId;
  if (req.user.role_code === 'caissier' && req.user.unit_id != null) {
    opts.unitId = req.user.unit_id;
  }
  return opts;
}

// Export Excel des charges (filtres).
router.get('/export/xlsx', async (req, res) => {
  const db = getDb();
  const rows = charges.lister(db, buildFilters(req));
  const { buildWorkbook, workbookBuffer } = require('../services/excel');
  const enriched = rows.map((r) => ({
    ...r,
    driver: `${r.driver_last_name} ${r.driver_first_name} (${r.driver_matricule})`,
    vehicle: r.vehicle_registration ? `${r.vehicle_registration} — ${r.vehicle_brand} ${r.vehicle_model}` : '—',
    category_label: charges.categoryLabel(r.category),
  }));
  const wb = await buildWorkbook('Charges sur versements', [
    { key: 'receipt_number', header: 'Reçu', width: 18 },
    { key: 'payment_date', header: 'Date', width: 12 },
    { key: 'payment_time', header: 'Heure', width: 10 },
    { key: 'driver', header: 'Chauffeur', width: 24 },
    { key: 'vehicle', header: 'Véhicule', width: 22 },
    { key: 'unit_name', header: 'Unité', width: 14 },
    { key: 'category_label', header: 'Catégorie', width: 14 },
    { key: 'amount', header: 'Montant (FCFA)', width: 16 },
    { key: 'observation', header: 'Observation', width: 24 },
    { key: 'created_by_name', header: 'Créé par', width: 16 },
  ], enriched);
  const buf = await workbookBuffer(wb);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="charges.xlsx"');
  res.send(Buffer.from(buf));
});

// Export PDF des charges (filtres).
router.get('/export/pdf', async (req, res) => {
  const db = getDb();
  const rows = charges.lister(db, buildFilters(req));
  const enriched = rows.map((r) => ({
    ...r,
    driver: `${r.driver_last_name} ${r.driver_first_name} (${r.driver_matricule})`,
    vehicle: r.vehicle_registration ? `${r.vehicle_registration} — ${r.vehicle_brand} ${r.vehicle_model}` : '—',
    category_label: charges.categoryLabel(r.category),
    amount_str: Number(r.amount).toLocaleString('fr-FR'),
  }));
  const { reportPdf } = require('../services/pdf');
  const doc = reportPdf('CHARGES SUR VERSEMENTS', [
    { key: 'receipt_number', header: 'Reçu' },
    { key: 'payment_date', header: 'Date' },
    { key: 'driver', header: 'Chauffeur' },
    { key: 'vehicle', header: 'Véhicule' },
    { key: 'unit_name', header: 'Unité' },
    { key: 'category_label', header: 'Catégorie' },
    { key: 'amount_str', header: 'Montant (FCFA)' },
  ], enriched, `${rows.length} charge(s) — généré le ${new Date().toLocaleDateString('fr-FR')}`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="charges.pdf"');
  doc.pipe(res);
  doc.end();
});

module.exports = router;
