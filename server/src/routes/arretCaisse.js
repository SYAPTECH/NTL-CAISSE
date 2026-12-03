/**
 * NTL GESTION CAISSE — Routes de l'arrêté de caisse journalier.
 *
 * Génération automatique (PDF + Excel) de l'arrêté de caisse pour une session.
 * Droits : caissier (sa propre caisse), responsable (son unité),
 * administrateur/direction/financier/pdg (toutes les caisses).
 */
const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeProfile } = require('../services/scoping');
const arretCaisse = require('../services/arretCaisse');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('arret'));

// Vérifie que l'utilisateur peut consulter cette session.
function verifierAcces(req, sessionId, db) {
  const p = scopeProfile(req.user);
  const s = db.prepare(
    `SELECT s.id AS session_id, s.opened_by AS cashier_id, cr.cashier_id AS register_cashier_id
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     WHERE s.id=?`
  ).get(sessionId);
  if (!s) return { ok: false, status: 404, error: 'Session introuvable' };
  if (p.global) return { ok: true, session: s };
  if (req.user.role_code === 'caissier') return s.register_cashier_id === req.user.id ? { ok: true, session: s } : { ok: false, status: 403, error: 'Accès refusé' };
  if (p.unitId != null) {
    const registerUnit = db.prepare(
      `SELECT u.unit_id FROM cash_registers cr JOIN users u ON u.id=cr.cashier_id WHERE cr.id=(
        SELECT cash_register_id FROM cash_sessions WHERE id=?
      )`
    ).get(sessionId);
    if (registerUnit && registerUnit.unit_id === p.unitId) return { ok: true, session: s };
  }
  return { ok: false, status: 403, error: 'Accès refusé' };
}

// Données de l'arrêté (JSON).
router.get('/:id', async (req, res) => {
  const db = getDb();
  const acc = verifierAcces(req, req.params.id, db);
  if (!acc.ok) return res.status(acc.status).json({ error: acc.error });
  let data;
  try { data = arretCaisse.preparer(db, req.params.id); }
  catch(e) { if(e.code==='ARRET_CONFLICT')return res.status(409).json({error:e.message}); throw e; }
  if (!data) return res.status(404).json({ error: 'Données introuvables' });
  res.json({ arret: data });
});

// Génération PDF de l'arrêté.
router.get('/:id/pdf', async (req, res) => {
  const db = getDb();
  const acc = verifierAcces(req, req.params.id, db);
  if (!acc.ok) return res.status(acc.status).json({ error: acc.error });
  let data;
  try { data = arretCaisse.preparer(db, req.params.id); }
  catch(e) { if(e.code==='ARRET_CONFLICT')return res.status(409).json({error:e.message}); throw e; }
  if (!data) return res.status(404).json({ error: 'Données introuvables' });
  const { arretCaissePdf } = require('../services/pdf');
  const doc = arretCaissePdf(data);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="arret-caisse-${data.session_date}-${req.params.id}.pdf"`);
  doc.pipe(res);
  doc.end();
});

// Génération Excel de l'arrêté.
router.get('/:id/xlsx', async (req, res) => {
  const db = getDb();
  const acc = verifierAcces(req, req.params.id, db);
  if (!acc.ok) return res.status(acc.status).json({ error: acc.error });
  let data;
  try { data = arretCaisse.preparer(db, req.params.id); }
  catch(e) { if(e.code==='ARRET_CONFLICT')return res.status(409).json({error:e.message}); throw e; }
  if (!data) return res.status(404).json({ error: 'Données introuvables' });
  const { arretCaisseExcel, workbookBuffer } = require('../services/excel');
  const wb = await arretCaisseExcel(data);
  const buf = await workbookBuffer(wb);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `inline; filename="arret-caisse-${data.session_date}-${req.params.id}.xlsx"`);
  res.send(Buffer.from(buf));
});

module.exports = router;
