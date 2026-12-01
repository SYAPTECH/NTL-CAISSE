const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');
const { alertCashVariance } = require('../services/alerts');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('cash'));

// ---------------------------------------------------------------- caisses
router.get('/registers', (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT cr.*, (SELECT COUNT(*) FROM cash_sessions s WHERE s.cash_register_id=cr.id) AS session_count
     FROM cash_registers cr
     WHERE (? IN ('administrateur','direction','financier') OR cr.cashier_id=?)
     ORDER BY cr.id DESC`
  ).all(req.user.role_code, req.user.id);
  res.json(rows);
});

// ---------------------------------------------------------------- ouverture de caisse
// Règle : solde initial automatiquement 0 FCFA. La date/heure et le caissier sont
// automatiques. Le solde à zéro ne masque jamais les mouvements antérieurs (les
// sessions sont une partition par jour ; les historiques demeurent consultables).
router.post('/sessions/open', requireRole('caissier', 'administrateur', 'direction'), (req, res) => {
  const date = (req.body && req.body.date) || new Date().toISOString().slice(0, 10);
  const db = getDb();
  const cashierId = req.user.role_code === 'caissier' ? req.user.id : (req.body.cashierId || null);
  if (!cashierId) return res.status(400).json({ error: 'Cashier requis' });
  const register = db.prepare(
    `SELECT cr.id FROM cash_registers cr WHERE cr.cashier_id=? AND cr.is_active=1`
  ).get(cashierId);
  let registerId = register ? register.id : null;
  if (!registerId) {
    const rInfo = db.prepare(`INSERT INTO cash_registers (cashier_id, label) VALUES (?, 'Caisse principale')`)
      .run(cashierId);
    registerId = rInfo.lastInsertRowid;
  }
  const existing = db.prepare(
    `SELECT * FROM cash_sessions WHERE cash_register_id=? AND session_date=?`
  ).get(registerId, date);
  if (existing) {
    if (existing.status === 'ouverte') return res.status(409).json({ error: 'La caisse est déjà ouverte pour cette journée' });
    return res.status(409).json({ error: 'La caisse est déjà clôturée pour cette journée (consultez l\'historique)', sessionId: existing.id });
  }
  const info = db.prepare(
    `INSERT INTO cash_sessions (cash_register_id, session_date, opened_by, opening_balance)
     VALUES (?,?,?,0)`
  ).run(registerId, date, cashierId);
  audit(req.user, 'ouverture_caisse', 'cash_session', info.lastInsertRowid, { date, opening_balance: 0 });
  res.status(201).json({ id: info.lastInsertRowid, openingBalance: 0, date });
});

// ---------------------------------------------------------------- historique des sessions
router.get('/sessions', (req, res) => {
  const db = getDb();
  const { cashierId, date, status } = req.query;
  const where = [];
  const args = [];
  if (req.user.role_code === 'caissier') { where.push('cr.cashier_id = ?'); args.push(req.user.id); }
  else if (cashierId) { where.push('cr.cashier_id = ?'); args.push(cashierId); }
  if (date) { where.push('s.session_date = ?'); args.push(date); }
  if (status) { where.push('s.status = ?'); args.push(status); }
  const rows = db.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name,
            (SELECT COALESCE(SUM(m.amount),0) FROM cash_movements m WHERE m.cash_session_id=s.id) AS total_movements,
            (SELECT COUNT(*) FROM cash_movements m WHERE m.cash_session_id=s.id) AS movement_count
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY s.session_date DESC, s.id DESC
     LIMIT 300`
  ).all(...args);
  res.json(rows);
});

router.get('/sessions/:id', (req, res) => {
  const db = getDb();
  const s = db.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name, cl.*
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     LEFT JOIN cash_closures cl ON cl.cash_session_id = s.id
     WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (req.user.role_code === 'caissier' && s.cashier_id !== req.user.id) return res.status(403).json({ error: 'Accès refusé' });
  const movements = db.prepare(
    `SELECT m.*, p.receipt_number, p.payment_method AS payment_method
     FROM cash_movements m
     LEFT JOIN payments p ON p.id = m.payment_id
     WHERE m.cash_session_id=? ORDER BY m.created_at`
  ).all(req.params.id);
  const payments = db.prepare(
    `SELECT p.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule
     FROM payments p JOIN drivers d ON d.id = p.driver_id
     WHERE p.cash_session_id=? ORDER BY p.payment_date, p.payment_time`
  ).all(req.params.id);
  res.json({ ...s, movements, payments });
});

// ---------------------------------------------------------------- clôture de caisse
router.post('/sessions/:id/close', requireRole('caissier', 'administrateur', 'direction'), (req, res) => {
  const { countedCash, note } = req.body || {};
  const db = getDb();
  const s = db.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (s.status !== 'ouverte') return res.status(409).json({ error: 'La caisse est déjà clôturée. Toute régularisation ultérieure est tracée et autorisée.' });
  if (req.user.role_code === 'caissier' && s.cashier_id !== req.user.id) return res.status(403).json({ error: 'Accès refusé' });

  const expectedCash = db.prepare(
    `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
     JOIN payments p ON p.id = m.payment_id
     WHERE m.cash_session_id=? AND m.type='encaissement' AND p.payment_method='especes'`
  ).get(s.id).v;
  const electronicTotal = db.prepare(
    `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
     JOIN payments p ON p.id = m.payment_id
     WHERE m.cash_session_id=? AND m.type='encaissement' AND p.payment_method != 'especes'`
  ).get(s.id).v;
  const totalDeclared = db.prepare(
    `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
     WHERE m.cash_session_id=? AND m.type='encaissement'`
  ).get(s.id).v;
  const counted = countedCash !== undefined && countedCash !== null ? parseFloat(countedCash) : null;
  const difference = counted === null ? 0 : Math.round((counted - expectedCash) * 100) / 100;
  const closureStatus = difference === 0 ? 'cloturee' : 'ecarte';

  const tx = db.transaction(() => {
    // Si une clôture existe déjà (après une réouverture), on la remplace pour
    // permettre une nouvelle clôture — l'historique est tracé via l'audit.
    db.prepare('DELETE FROM cash_closures WHERE cash_session_id=?').run(s.id);
    const rInfo = db.prepare(
      `INSERT INTO cash_closures (cash_session_id, expected_cash, counted_cash, electronic_total, total_declared, difference, note, closure_status, closed_by)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(s.id, expectedCash, counted, electronicTotal, totalDeclared, difference,
      note || null, closureStatus, req.user.id);
    db.prepare(`UPDATE cash_sessions SET status='cloturee', closed_at=datetime('now'), closed_by=? WHERE id=?`)
      .run(req.user.id, s.id);
    audit(req.user, 'cloture_caisse', 'cash_session', s.id,
      { expectedCash, counted, electronicTotal, difference, closureStatus });
    return rInfo.lastInsertRowid;
  });
  const closureId = tx();

  // Alerte 3 : écart entre espèces théoriques et espèces comptées.
  if (difference !== 0) {
    alertCashVariance(db, {
      id: closureId, expected_cash: expectedCash, counted_cash: counted,
      difference, session_date: s.session_date,
      assigned_to: req.user.id,
    });
  }
  // Alerte 2 masquée : la caisse est clôturée, suppression de l'alerte en attente si any.
  db.prepare(`UPDATE notifications SET status='traitee' WHERE type='caisse_non_cloturee' AND entity_type='cash_session' AND entity_id=?`).run(s.id);
  res.json({ ok: true, closure: { id: closureId, expectedCash, counted, electronicTotal, difference, closureStatus } });
});

// ---------------------------------------------------------------- clôtures (historique)
router.get('/closures', (req, res) => {
  const db = getDb();
  const { from, to, cashierId } = req.query;
  const where = [];
  const args = [];
  if (req.user.role_code === 'caissier') { where.push('cr.cashier_id = ?'); args.push(req.user.id); }
  else if (cashierId) { where.push('cr.cashier_id = ?'); args.push(cashierId); }
  if (from) { where.push('s.session_date >= ?'); args.push(from); }
  if (to) { where.push('s.session_date <= ?'); args.push(to); }
  const rows = db.prepare(
    `SELECT cl.*, s.session_date, s.cash_register_id, cr.cashier_id, u.full_name AS cashier_name,
            cu.full_name AS closed_by_name
     FROM cash_closures cl
     JOIN cash_sessions s ON s.id = cl.cash_session_id
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     LEFT JOIN users cu ON cu.id = cl.closed_by
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY s.session_date DESC LIMIT 300`
  ).all(...args);
  res.json(rows);
});

// Régularisation d'une clôture (traçabilité obligatoire, jamais de modification silencieuse).
router.post('/closures/:id/regularize', requireRole('administrateur', 'financier'), (req, res) => {
  const { countedCash, note } = req.body || {};
  if (!note) return res.status(400).json({ error: 'Le motif de régularisation est obligatoire' });
  const db = getDb();
  const cl = db.prepare('SELECT * FROM cash_closures WHERE id=?').get(req.params.id);
  if (!cl) return res.status(404).json({ error: 'Clôture introuvable' });
  const counted = parseFloat(countedCash);
  const difference = Math.round((counted - cl.expected_cash) * 100) / 100;
  db.prepare(
    `UPDATE cash_closures SET counted_cash=?, difference=?, note=?, closure_status=?
     WHERE id=?`
  ).run(counted, difference, `[RÉGULARISÉ] ${note}`, difference === 0 ? 'regularise' : 'ecarte', cl.id);
  audit(req.user, 'regularisation_cloture', 'cash_closure', cl.id, { countedCash, note });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- réouverture de caisse
// Réouverture explicite d'une caisse clôturée : motif obligatoire, historique
// complet des réouvertures conservé. Une nouvelle clôture peut être effectuée
// après les opérations supplémentaires (nouvel arrêté généré sans écraser).
router.post('/sessions/:id/reopen', requireRole('caissier', 'administrateur', 'direction'), (req, res) => {
  const { reason } = req.body || {};
  if (!reason || !reason.trim()) {
    return res.status(400).json({ error: 'Le motif de réouverture est obligatoire' });
  }
  const db = getDb();
  const s = db.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (s.status !== 'cloturee') return res.status(409).json({ error: 'La caisse n\'est pas clôturée — aucune réouverture nécessaire' });
  if (req.user.role_code === 'caissier' && s.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé — cette caisse n\'est pas la vôtre' });
  }
  const tx = db.transaction(() => {
    // Historique de la réouverture.
    const rInfo = db.prepare(
      `INSERT INTO cash_reopenings (cash_session_id, reason, reopened_by) VALUES (?,?,?)`
    ).run(s.id, reason, req.user.id);
    // Rouvre la session pour accepter de nouveaux versements.
    db.prepare(`UPDATE cash_sessions SET status='ouverte', closed_at=NULL WHERE id=?`).run(s.id);
    audit(req.user, 'reouverture_caisse', 'cash_session', s.id, { reason });
    return rInfo.lastInsertRowid;
  });
  const reopeningId = tx();
  res.status(201).json({ ok: true, reopeningId, status: 'ouverte' });
});

// Historique des réouvertures d'une session.
router.get('/sessions/:id/reopenings', (req, res) => {
  const db = getDb();
  const s = db.prepare(
    `SELECT cr.cashier_id FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (req.user.role_code === 'caissier' && s.cashier_id !== req.user.id) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  const rows = db.prepare(
    `SELECT rp.*, u.full_name AS reopened_by_name
     FROM cash_reopenings rp
     LEFT JOIN users u ON u.id = rp.reopened_by
     WHERE rp.cash_session_id=? ORDER BY rp.id`
  ).all(req.params.id);
  res.json({ reopenings: rows });
});

module.exports = router;
