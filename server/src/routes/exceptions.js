/**
 * NTL GESTION CAISSE — Routes des autorisations de versement exceptionnel.
 *
 * Un versement exceptionnel permet à un caissier d'une autre unité d'encaisser
 * pour un chauffeur/véhicule d'une unité différente. Conditions :
 *  - Autorisation du responsable de l'unité d'origine.
 *  - Motif obligatoire.
 *  - Traçabilité complète.
 */
const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeProfile } = require('../services/scoping');
const { audit } = require('../services/businessRules');
const exceptions = require('../services/exceptions');

const router = express.Router();
router.use(authenticate);

// Liste des autorisations (isolement par unité).
router.get('/', (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const opts = { ...req.query };
  if (!p.global && p.unitId != null) opts.unitId = p.unitId;
  res.json({ autorisations: exceptions.lister(db, opts) });
});

// Détail d'une autorisation.
router.get('/:id', (req, res) => {
  const db = getDb();
  const p = scopeProfile(req.user);
  const a = exceptions.getParId(db, req.params.id);
  if (!a) return res.status(404).json({ error: 'Autorisation introuvable' });
  if (!p.global && Number(a.origin_unit_id) !== p.unitId) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  res.json({ autorisation: a });
});

// Création d'une autorisation (responsable d'unité / administrateur / direction / financier).
router.post('/', requireRole('responsable_unite', 'administrateur', 'direction', 'financier'), (req, res) => {
  const { driverId, vehicleId, replacementCashierId, reason } = req.body || {};
  if (!driverId || !replacementCashierId || !reason) {
    return res.status(400).json({ error: 'chauffeur, caissier de remplacement et motif obligatoires' });
  }
  const db = getDb();
  const p = scopeProfile(req.user);
  const driver = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!driver) return res.status(404).json({ error: 'Chauffeur introuvable' });
  // Un responsable d'unité ne peut autoriser que pour sa propre unité.
  if (!p.global && p.unitId != null && Number(driver.unit_id) !== p.unitId) {
    return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité' });
  }
  try {
    const result = exceptions.creer(db, {
      driverId,
      vehicleId,
      originUnitId: driver.unit_id,
      replacementCashierId,
      reason,
      authorizedBy: req.user.id,
    });
    audit(req.user, 'autorisation_exceptionnelle', 'payment_exception_authorization', result.id, {
      driverId, replacementCashierId, reason,
    });
    res.status(201).json({ ok: true, autorisation: result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Marquer une autorisation comme utilisée (après versement enregistré).
router.post('/:id/utiliser', requireRole('caissier', 'administrateur', 'direction', 'financier'), (req, res) => {
  const { paymentId } = req.body || {};
  if (!paymentId) return res.status(400).json({ error: 'paymentId obligatoire' });
  const db = getDb();
  const p = scopeProfile(req.user);
  const a = exceptions.getParId(db, req.params.id);
  if (!a) return res.status(404).json({ error: 'Autorisation introuvable' });
  if (!p.global && Number(a.replacement_cashier_id) !== req.user.id && Number(a.origin_unit_id) !== p.unitId) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  try {
    const used = exceptions.utiliser(db, req.params.id, paymentId, req.user.id);
    audit(req.user, 'utilisation_autorisation_exceptionnelle', 'payment_exception_authorization', req.params.id, { paymentId });
    res.json({ ok: true, autorisation: used });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Annulation d'une autorisation non utilisée.
router.post('/:id/annuler', requireRole('administrateur', 'direction', 'financier'), (req, res) => {
  const db = getDb();
  try {
    const a = exceptions.annuler(db, req.params.id, req.user.id);
    audit(req.user, 'annulation_autorisation_exceptionnelle', 'payment_exception_authorization', req.params.id, {});
    res.json({ ok: true, autorisation: a });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
