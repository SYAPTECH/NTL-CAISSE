const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);

const ROLES = {
  administrateur: { name: 'Administrateur de l\'application' },
  direction: { name: 'Direction NTL' },
  financier: { name: 'Responsable financier / Comptabilité' },
  caissier: { name: 'Caissier' },
  responsable_unite: { name: 'Responsable d\'unité' },
};

// Tous les rôles disponibles (pour l'administrateur).
router.get('/roles', requireRole('administrateur'), (req, res) => {
  res.json(Object.entries(ROLES).map(([code, v]) => ({ code, ...v })));
});

// Liste des utilisateurs
router.get('/', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT u.id, u.username, u.full_name, u.email, r.code AS role_code, u.unit_id, un.name AS unit_name,
            u.is_active, u.must_change_password, u.last_login_at, u.created_at
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN units un ON un.id = u.unit_id
     ORDER BY u.id`
  ).all();
  res.json(rows);
});

// Création d'un compte (administrateur)
router.post('/', requireRole('administrateur'), (req, res) => {
  const { username, password, fullName, email, role, unitId, mustChangePassword } = req.body || {};
  if (!username || !password || !fullName || !role) {
    return res.status(400).json({ error: 'Champs obligatoires : username, password, fullName, role' });
  }
  if (!ROLES[role]) return res.status(400).json({ error: 'Rôle invalide' });
  if (password.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères' });
  const db = getDb();
  const roleRow = db.prepare('SELECT id FROM roles WHERE code=?').get(role);
  if (!roleRow) return res.status(400).json({ error: 'Rôle non configurable' });
  try {
    const info = db.prepare(
      `INSERT INTO users (username, password_hash, full_name, email, role_id, unit_id, must_change_password)
       VALUES (?,?,?,?,?,?,?)`
    ).run(username, bcrypt.hashSync(password, 10), fullName, email || null, roleRow.id, unitId || null, mustChangePassword ? 1 : 0);
    audit(req.user, 'creation_utilisateur', 'user', info.lastInsertRowid, { username, role });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Utilisateur déjà existant (nom d\'utilisateur déjà pris)' });
  }
});

// Modification / désactivation
router.put('/:id', requireRole('administrateur'), (req, res) => {
  const { fullName, email, role, unitId, isActive, password } = req.body || {};
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  const fields = [];
  const args = [];
  if (fullName !== undefined) { fields.push('full_name=?'); args.push(fullName); }
  if (email !== undefined) { fields.push('email=?'); args.push(email); }
  if (isActive !== undefined) { fields.push('is_active=?'); args.push(isActive ? 1 : 0); }
  if (role !== undefined && ROLES[role]) {
    const roleRow = db.prepare('SELECT id FROM roles WHERE code=?').get(role);
    if (roleRow) { fields.push('role_id=?'); args.push(roleRow.id); }
  }
  if (unitId !== undefined) { fields.push('unit_id=?'); args.push(unitId); }
  if (password) {
    if (password.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères' });
    fields.push('password_hash=?'); args.push(bcrypt.hashSync(password, 10));
  }
  if (fields.length) {
    fields.push(`updated_at=datetime('now')`);
    args.push(req.params.id);
    db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id=?`).run(...args);
  }
  audit(req.user, 'modification_utilisateur', 'user', user.id, { fields });
  res.json({ ok: true });
});

// Réinitialisation du mot de passe par l'administrateur
router.post('/:id/reset-password', requireRole('administrateur'), (req, res) => {
  const { newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'Mot de passe invalide' });
  }
  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  db.prepare(`UPDATE users SET password_hash=?, must_change_password=1, updated_at=datetime('now') WHERE id=?`)
    .run(bcrypt.hashSync(newPassword, 10), user.id);
  audit(req.user, 'reinitialisation_mot_de_passe', 'user', user.id);
  res.json({ ok: true });
});

module.exports = router;
