/**
 * NTL GESTION CAISSE — Routes Admin : gestion des identifiants, remplacements
 * et montants de versement centralisés.
 *
 * Réservé aux profils autorisés : administrateur, direction.
 */
const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { attribuerIdentifiant, libererIdentifiant, identifierDeEntite, listerPool, identifiersDisponibles } = require('../services/identifiants');
const { getMontantActif, setMontant, historique, resynchroniser } = require('../services/paymentAmounts');
const { audit } = require('../services/businessRules');

const router = express.Router();
// Resynchronisation manuelle / planifiée du montant officiel vers tous les
// chauffeurs actifs et véhicules actifs. Idempotent.
// Définie AVANT router.use(authenticate) : autorisée soit par un profil
// admin/direction (JWT), soit par une clé sync (header x-sync-token) pour
// un planificateur externe (cron / GitHub Actions).
router.post('/montants/resynchroniser', (req, res) => {
  const syncToken = req.get('x-sync-token');
  // Autorise soit une clé sync (header x-sync-token), soit un JWT valide
  // d'un profil admin/direction (vérifié manuellement car cette route est
  // définie avant le middleware authenticate global).
  let authorized = (syncToken && syncToken === process.env.SYNC_TOKEN);
  if (!authorized) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      try {
        const jwt = require('jsonwebtoken');
        const payload = jwt.verify(token, require('../config').jwtSecret);
        const db = getDb();
        const user = db.prepare(
          `SELECT u.*, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`
        ).get(payload.sub);
        if (user && ADMIN_ROLES.includes(user.role_code)) authorized = true;
      } catch (_e) { /* token invalide → non autorisé */ }
    }
  }
  if (!authorized) return res.status(403).json({ error: 'Accès refusé' });
  try {
    const result = resynchroniser(getDb(), 'resync');
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.use(authenticate);

const ADMIN_ROLES = ['administrateur', 'direction'];

// ---------------------------------------------------------------- Identifiants (pool)
// Liste tous les identifiants du pool avec leur statut.
router.get('/identifiants', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const { type } = req.query;
  const rows = listerPool(db, type);
  res.json({ identifiants: rows });
});

// Identifiants disponibles (pour réattribution).
router.get('/identifiants/disponibles', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const { type } = req.query;
  const rows = identifiersDisponibles(db, type);
  res.json({ disponibles: rows });
});

// Libérer un identifiant (après désactivation / départ).
router.post('/identifiants/liberer', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const { type, entityId, motif } = req.body || {};
  if (!type || !entityId) return res.status(400).json({ error: 'type et entityId obligatoires' });
  const identifier = libererIdentifiant(db, type, entityId, motif, req.user.username);
  if (!identifier) return res.status(404).json({ error: 'Aucun identifiant actif trouvé pour cette entité' });
  audit(req.user, 'liberation_identifiant', type, entityId, { type, motif, identifier });
  res.json({ ok: true, identifier_libere: identifier });
});

// Réattribuer un identifiant à une entité (nouveau numéro ou reprise d'un ancien).
router.post('/identifiants/reattribuer', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const { type, entityId, entityLabel, identifier, motif } = req.body || {};
  if (!type || !entityId) return res.status(400).json({ error: 'type et entityId obligatoires' });
  try {
    const result = attribuerIdentifiant(db, type, entityId, entityLabel || `Entité ${entityId}`, identifier || null);
    audit(req.user, 'reattribution_identifiant', type, entityId, { type, identifier: result, motif });
    res.status(200).json({ ok: true, identifier: result });
  } catch (e) {
    res.status(409).json({ error: e.message });
  }
});

// ---------------------------------------------------------------- Remplacements
// Liste des remplacements (véhicules et chauffeurs).
router.get('/remplacements', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM replacement_records ORDER BY date_remplacement DESC LIMIT 500`).all();
  res.json({ remplacements: rows });
});

// ---------------------------------------------------------------- Montants de versement
// Montant actif actuel.
router.get('/montants', (req, res) => {
  const db = getDb();
  const actif = getMontantActif(db);
  res.json({ montant: actif });
});

// Modifier le montant officiel (appliqué à tous, synchronisé partout).
router.put('/montants', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const { amount, note } = req.body || {};
  try {
    const result = setMontant(db, amount, req.user.username, note);
    audit(req.user, 'modification_montant_versement', 'setting', 0, { oldAmount: result.oldAmount, newAmount: result.newAmount });
    res.json({ ok: true, ...result, montant: getMontantActif(db) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Historique des changements de montant.
router.get('/montants/historique', requireRole(...ADMIN_ROLES), (req, res) => {
  const db = getDb();
  res.json({ historique: historique(db) });
});

module.exports = router;
