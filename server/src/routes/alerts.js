const express = require('express');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');
const { scopeProfile } = require('../services/scoping');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);

// Permissions : filtre les alertes selon le rôle de l'utilisateur.
function scopeWhere(user) {
  const where = [];
  const args = [];
  if (user.role_code === 'responsable_unite') {
    where.push('(n.unit_id = ? OR n.assigned_to = ?)');
    args.push(user.unit_id, user.id);
  } else if (user.role_code === 'caissier') {
    where.push('(n.assigned_to = ? OR (n.entity_type = ? AND n.entity_id IN (SELECT id FROM payments WHERE cashier_id = ?)))');
    args.push(user.id, 'payment', user.id);
  } else if (!scopeProfile(user).global) {
    // Une fonction inconnue ne doit pas hériter de toutes les notifications.
    where.push('1=0');
  }
  return { where, args };
}

// Applique exactement le même périmètre aux mutations qu'à la liste.
function visibleNotification(db, user, id) {
  const {where,args}=scopeWhere(user);
  return db.prepare(`SELECT n.* FROM notifications n WHERE n.id=? ${where.length ? 'AND '+where.join(' AND ') : ''}`).get(id,...args);
}

// Liste des alertes/notifications selon les permissions.
router.get('/', (req, res) => {
  const db = getDb();
  const { status, type, scope } = req.query;
  const { where, args } = scopeWhere(req.user);
  // « scope=mine » → uniquement les alertes assignées à l'utilisateur.
  if (scope === 'mine') {
    where.push('n.assigned_to = ?');
    args.push(req.user.id);
  }
  if (status) { where.push('n.status = ?'); args.push(status); }
  if (type) { where.push('n.type = ?'); args.push(type); }
  const rows = db.prepare(
    `SELECT n.*, u.full_name AS assigned_name, un.name AS unit_name
     FROM notifications n
     LEFT JOIN users u ON u.id = n.assigned_to
     LEFT JOIN units un ON un.id = n.unit_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY n.created_at DESC LIMIT 200`
  ).all(...args);
  res.json(rows);
});

router.get('/types', (req, res) => {
  res.json(require('../services/alerts').ALERT_TYPES);
});

// Marque une alerte comme lue (consultée).
router.post('/:id/read', (req, res) => {
  const db = getDb();
  const n = visibleNotification(db, req.user, req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  db.prepare(`UPDATE notifications SET status='consultee', read_at=datetime('now') WHERE id=?`).run(n.id);
  res.json({ ok: true });
});

// Archive une alerte (historique conservé, restaurable).
router.post('/:id/archive', (req, res) => {
  const db = getDb();
  const n = visibleNotification(db, req.user, req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  db.prepare(`UPDATE notifications SET status='archivee', archived_at=datetime('now'), archived_by=? WHERE id=?`)
    .run(req.user.id, n.id);
  require('../services/businessRules').audit(req.user, 'archivage_alerte', 'notification', n.id, {});
  res.json({ ok: true });
});

// Restaure une alerte archivée (retourne à « nouvelle » si jamais lue, sinon consultée).
router.post('/:id/restore', (req, res) => {
  const db = getDb();
  const n = visibleNotification(db, req.user, req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  const next = n.read_at ? 'consultee' : 'nouvelle';
  db.prepare(`UPDATE notifications SET status=?, archived_at=NULL, archived_by=NULL WHERE id=?`)
    .run(next, n.id);
  res.json({ ok: true });
});

// Marque toutes les alertes accessibles comme lues.
router.post('/mark-all-read', (req, res) => {
  const db = getDb();
  const { where, args } = scopeWhere(req.user);
  const set = ['status=?', "read_at=datetime('now')"];
  const params = ['consultee', ...args];
  db.prepare(`UPDATE notifications AS n SET ${set.join(', ')} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`)
    .run(...params);
  res.json({ ok: true });
});

// Traitement d'une alerte (résout la cause).
router.post('/:id/handle', (req, res) => {
  const { resolution } = req.body || {};
  const db = getDb();
  const n = visibleNotification(db, req.user, req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  db.prepare(`UPDATE notifications SET status='traitee', read_at=datetime('now') WHERE id=?`).run(n.id);
  require('../services/businessRules').audit(req.user, 'traitement_alerte', 'notification', n.id, { resolution: resolution || null });
  res.json({ ok: true });
});

module.exports = router;
