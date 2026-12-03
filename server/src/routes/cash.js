const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');
const { alertCashVariance } = require('../services/alerts');
const { scopeProfile, RESTRICTED_ROLES } = require('../services/scoping');

// Un comptage absent ou mal formé ne doit jamais être interprété comme un
// solde compté nul ou comme une clôture sans écart. Zéro saisi reste valable.
function parseCountedCash(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim();
  if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER / 100 ? amount : null;
}

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('cash'));
router.use((req,res,next)=>{
  if(!scopeProfile(req.user).global && !RESTRICTED_ROLES.includes(req.user.role_code)) return res.status(403).json({error:'Périmètre de caisse non défini'});
  next();
});
function readScope(user){
  const p=scopeProfile(user);
  if(p.global)return {where:'',args:[]};
  if(user.role_code==='caissier')return {where:'cr.cashier_id=?',args:[user.id]};
  if(p.unitId!=null)return {where:'u.unit_id=?',args:[p.unitId]};
  return {where:'1=0',args:[]};
}
function canReadSession(user,s){
  const p=scopeProfile(user);
  if(p.global)return true;
  if(user.role_code==='caissier')return s.cashier_id===user.id;
  return p.unitId!=null && Number(s.cashier_unit_id)===p.unitId;
}

// ---------------------------------------------------------------- caisses
router.get('/registers', (req, res) => {
  const db = getDb();
  const scope=readScope(req.user);
  const rows = db.prepare(
    `SELECT cr.*, (SELECT COUNT(*) FROM cash_sessions s WHERE s.cash_register_id=cr.id) AS session_count
     FROM cash_registers cr JOIN users u ON u.id=cr.cashier_id
     ${scope.where ? 'WHERE '+scope.where : ''}
     ORDER BY cr.id DESC`
  ).all(...scope.args);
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
  const scope=readScope(req.user);
  if(scope.where){where.push(scope.where);args.push(...scope.args);}
  if (cashierId) { where.push('cr.cashier_id = ?'); args.push(cashierId); }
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
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name, u.unit_id AS cashier_unit_id,
            cl.id AS closure_id, cl.cash_session_id, cl.expected_cash,
            cl.counted_cash, cl.electronic_total, cl.total_declared,
            cl.difference, cl.note, cl.closure_status,
            cl.closed_by AS closure_closed_by, cl.closed_at AS closure_closed_at
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     LEFT JOIN cash_closures cl ON cl.cash_session_id = s.id
     WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (!canReadSession(req.user,s)) return res.status(403).json({ error: 'Accès refusé' });
  const movements = db.prepare(
    `SELECT m.*, p.receipt_number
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

  const counted = parseCountedCash(countedCash);
  if (counted === null) return res.status(400).json({ error: 'Montant compté obligatoire : saisir un nombre positif ou zéro' });
  let expectedCash, electronicTotal, difference, closureStatus;
  const tx = db.transaction(() => {
    const current=db.prepare('SELECT status FROM cash_sessions WHERE id=?').get(s.id);
    if (!current || current.status!=='ouverte') throw Object.assign(new Error('La caisse a déjà été clôturée'),{code:'CASH_CONFLICT'});
    expectedCash = db.prepare(
      `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
       JOIN payments p ON p.id = m.payment_id
       WHERE m.cash_session_id=? AND m.type IN ('encaissement','ajustement','regularisation') AND m.payment_method='especes'`
    ).get(s.id).v;
    electronicTotal = db.prepare(
      `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
       JOIN payments p ON p.id = m.payment_id
       WHERE m.cash_session_id=? AND m.type IN ('encaissement','ajustement','regularisation') AND m.payment_method != 'especes'`
    ).get(s.id).v;
    const totalDeclared = db.prepare(
      `SELECT COALESCE(SUM(m.amount),0) AS v FROM cash_movements m
       WHERE m.cash_session_id=? AND m.type IN ('encaissement','ajustement','regularisation')`
    ).get(s.id).v;
    difference = Math.round((counted - expectedCash) * 100) / 100;
    closureStatus = difference === 0 ? 'cloturee' : 'ecarte';
    // L'ancienne clôture et tous ses montants restent consultables, même si
    // la table courante n'autorise qu'une clôture active par session.
    const previous=db.prepare('SELECT * FROM cash_closures WHERE cash_session_id=?').get(s.id);
    if(previous) db.prepare("INSERT INTO cash_closure_history(cash_session_id,original_closure_id,snapshot_json,event,changed_by) VALUES(?,?,?,'nouvelle_cloture',?)").run(s.id,previous.id,JSON.stringify(previous),req.user.id);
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
  let closureId;
  try { closureId = tx.immediate(); }
  catch(e) { if(e.code==='CASH_CONFLICT') return res.status(409).json({error:e.message}); throw e; }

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
  const scope=readScope(req.user);
  if(scope.where){where.push(scope.where);args.push(...scope.args);}
  if (cashierId) { where.push('cr.cashier_id = ?'); args.push(cashierId); }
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

// Régularisation d'une clôture : snapshot avant changement, et seulement
// tant que la session reste fermée (sans concurrence de réouverture).
router.post('/closures/:id/regularize', requireRole('administrateur', 'financier'), (req,res)=>{
  const note=typeof req.body?.note==='string'?req.body.note.trim():'';
  if(!note || note.length>500)return res.status(400).json({error:'Motif obligatoire (500 caractères maximum)'});
  const counted=parseCountedCash(req.body?.countedCash);
  if(counted===null)return res.status(400).json({error:'Montant compté obligatoire : saisir un nombre positif ou zéro'});
  const db=getDb();
  try {
    db.transaction(()=>{
      const cl=db.prepare(`SELECT cl.*,s.status AS session_status FROM cash_closures cl JOIN cash_sessions s ON s.id=cl.cash_session_id WHERE cl.id=?`).get(req.params.id);
      if(!cl)throw Object.assign(new Error('Clôture introuvable'),{code:'CLOSURE_MISSING'});
      if(cl.session_status!=='cloturee')throw Object.assign(new Error('La caisse est ouverte : effectuer une nouvelle clôture avant de régulariser'),{code:'CLOSURE_CONFLICT'});
      const {session_status,...previous}=cl;
      const difference=Math.round((counted-cl.expected_cash)*100)/100;
      db.prepare("INSERT INTO cash_closure_history(cash_session_id,original_closure_id,snapshot_json,event,changed_by) VALUES(?,?,?,'regularisation',?)").run(cl.cash_session_id,cl.id,JSON.stringify(previous),req.user.id);
      db.prepare("UPDATE cash_closures SET counted_cash=?,difference=?,note=?,closure_status=? WHERE id=?").run(counted,difference,`[RÉGULARISÉ] ${note}`,difference===0?'regularise':'ecarte',cl.id);
      audit(req.user,'regularisation_cloture','cash_closure',cl.id,{countedCash:counted,note});
    }).immediate();
    res.json({ok:true});
  }catch(e){
    if(e.code==='CLOSURE_MISSING')return res.status(404).json({error:e.message});
    if(e.code==='CLOSURE_CONFLICT')return res.status(409).json({error:e.message});
    throw e;
  }
});

// ---------------------------------------------------------------- réouverture de caisse
// Réouverture explicite d'une caisse clôturée : motif obligatoire, historique
// complet des réouvertures conservé. Une nouvelle clôture peut être effectuée
// après les opérations supplémentaires (nouvel arrêté généré sans écraser).
router.post('/sessions/:id/reopen', requireRole('caissier', 'administrateur', 'direction'), require('../services/userPermissions').guard('cash.open'), (req, res) => {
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
    const current=db.prepare('SELECT status FROM cash_sessions WHERE id=?').get(s.id);
    if(!current || current.status!=='cloturee') throw Object.assign(new Error('La caisse est déjà ouverte'),{code:'REOPEN_CONFLICT'});
    // Historique de la réouverture.
    const rInfo = db.prepare(
      `INSERT INTO cash_reopenings (cash_session_id, reason, reopened_by) VALUES (?,?,?)`
    ).run(s.id, reason, req.user.id);
    // Rouvre la session pour accepter de nouveaux versements.
    db.prepare(`UPDATE cash_sessions SET status='ouverte', closed_at=NULL WHERE id=?`).run(s.id);
    audit(req.user, 'reouverture_caisse', 'cash_session', s.id, { reason });
    return rInfo.lastInsertRowid;
  });
  let reopeningId;
  try { reopeningId = tx.immediate(); } catch(e) { if(e.code==='REOPEN_CONFLICT') return res.status(409).json({error:e.message}); throw e; }
  res.status(201).json({ ok: true, reopeningId, status: 'ouverte' });
});

// Versions précédentes des clôtures, sous le même contrôle que la session.
router.get('/sessions/:id/closure-history', (req,res)=>{
  const db=getDb();
  const s=db.prepare(`SELECT cr.cashier_id,u.unit_id AS cashier_unit_id FROM cash_sessions s
    JOIN cash_registers cr ON cr.id=s.cash_register_id JOIN users u ON u.id=cr.cashier_id WHERE s.id=?`).get(req.params.id);
  if(!s)return res.status(404).json({error:'Session introuvable'});
  if(!canReadSession(req.user,s))return res.status(403).json({error:'Accès refusé'});
  const rows=db.prepare(`SELECT h.*,u.username AS actor FROM cash_closure_history h JOIN users u ON u.id=h.changed_by WHERE h.cash_session_id=? ORDER BY h.id DESC`).all(req.params.id);
  res.json({history:rows.map(({snapshot_json,...row})=>({...row,closure:JSON.parse(snapshot_json)}))});
});

// Historique des réouvertures d'une session.
router.get('/sessions/:id/reopenings', (req, res) => {
  const db = getDb();
  const s = db.prepare(
    `SELECT cr.cashier_id,u.unit_id AS cashier_unit_id FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id JOIN users u ON u.id=cr.cashier_id WHERE s.id=?`
  ).get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  if (!canReadSession(req.user,s)) return res.status(403).json({ error: 'Accès refusé' });
  const rows = db.prepare(
    `SELECT rp.*, u.full_name AS reopened_by_name
     FROM cash_reopenings rp
     LEFT JOIN users u ON u.id = rp.reopened_by
     WHERE rp.cash_session_id=? ORDER BY rp.id`
  ).all(req.params.id);
  res.json({ reopenings: rows });
});

module.exports = router;
