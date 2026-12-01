const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('audit'));

// Journal d'audit : consultation réservée à l'administrateur et à la direction.
// Aucune modification/suppression n'est possible (contrainte métier).
router.get('/', requireRole('administrateur', 'direction', 'pdg'), (req, res) => {
  const db = getDb();
  const { action, from, to, q } = req.query;
  const where = [];
  const args = [];
  if (action) { where.push('a.action = ?'); args.push(action); }
  if (from) { where.push('a.created_at >= ?'); args.push(from); }
  if (to) { where.push('a.created_at <= ?'); args.push(to + ' 23:59:59'); }
  if (q) { where.push('(a.username LIKE ? OR a.details LIKE ? OR a.action LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = db.prepare(
    `SELECT a.*, u.full_name AS user_display_name
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.user_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.id DESC LIMIT 500`
  ).all(...args);
  res.json(rows);
});

module.exports = router;
