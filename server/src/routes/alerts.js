const express = require('express');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Liste des alertes/notifications selon les permissions.
router.get('/', (req, res) => {
  const db = getDb();
  const { status, type } = req.query;
  const where = [];
  const args = [];
  if (req.user.role_code === 'responsable_unite') {
    where.push('(n.unit_id = ? OR n.assigned_to = ?)');
    args.push(req.user.unit_id, req.user.id);
  } else if (req.user.role_code === 'caissier') {
    where.push('(n.assigned_to = ? OR (n.entity_type = ? AND n.entity_id IN (SELECT id FROM payments WHERE cashier_id = ?)))');
    args.push(req.user.id, 'payment', req.user.id);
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

router.post('/:id/read', (req, res) => {
  const db = getDb();
  const n = db.prepare('SELECT * FROM notifications WHERE id=?').get(req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  db.prepare(`UPDATE notifications SET status='consultee', read_at=datetime('now') WHERE id=?`).run(n.id);
  res.json({ ok: true });
});

router.post('/:id/handle', (req, res) => {
  const { resolution } = req.body || {};
  const db = getDb();
  const n = db.prepare('SELECT * FROM notifications WHERE id=?').get(req.params.id);
  if (!n) return res.status(404).json({ error: 'Alerte introuvable' });
  db.prepare(`UPDATE notifications SET status='traitee', read_at=datetime('now') WHERE id=?`).run(n.id);
  require('../services/businessRules').audit(req.user, 'traitement_alerte', 'notification', n.id, { resolution: resolution || null });
  res.json({ ok: true });
});

module.exports = router;
