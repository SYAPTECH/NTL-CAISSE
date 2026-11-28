const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);

// Les rôles sont maintenant dynamiques (gestion par l'administrateur).
// Le rôle pdg est protégé : supervision en lecture seule.
const ROLES_BLOQUES = { pdg: true };

// Tous les rôles disponibles (dynamiques, persistés en base).
router.get('/roles', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const roles = db.prepare('SELECT * FROM roles ORDER BY id').all();
  const perms = db.prepare('SELECT * FROM permissions ORDER BY id').all();
  const links = db.prepare('SELECT role_id, permission_id FROM role_permissions').all();
  res.json({
    roles: roles.map(r => ({
      ...r,
      permissions: links.filter(l => l.role_id === r.id).map(l => perms.find(p => p.id === l.permission_id)).filter(Boolean),
    })),
    permissions: perms,
  });
});

// Création d'un rôle + affectation de permissions (administrateur)
router.post('/roles', requireRole('administrateur'), (req, res) => {
  const { code, name, permissions } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code et nom du rôle obligatoires' });
  const db = getDb();
  db.prepare('INSERT INTO roles (code, name, description) VALUES (?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name')
    .run(code, name, null);
  const role = db.prepare('SELECT id FROM roles WHERE code=?').get(code);
  if (Array.isArray(permissions)) {
    const ins = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?,?)');
    for (const pCode of permissions) {
      const p = db.prepare('SELECT id FROM permissions WHERE code=?').get(pCode);
      if (p) ins.run(role.id, p.id);
    }
  }
  audit(req.user, 'creation_role', 'role', role.id, { code, name, permissions });
  res.status(201).json({ id: role.id, code, name });
});

// Liste des utilisateurs (les comptes supprimés sont exclus des listes actives).
router.get('/', requireRole('administrateur', 'direction', 'responsable_unite', 'pdg'), (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT u.id, u.username, u.full_name, u.email, r.code AS role_code, r.name AS role_name,
            u.unit_id, un.name AS unit_name, u.num_caisse, u.profile_photo,
            u.is_active, u.must_change_password, u.last_login_at, u.created_at
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN units un ON un.id = u.unit_id
     WHERE u.deleted_at IS NULL
     ORDER BY u.id`
  ).all();
  res.json(rows);
});

// Suppression logique d'un compte (administrateur) — l'historique (audit,
// versements) est conservé ; le compte disparaît des listes et ne peut plus
// se connecter. Aucune donnée financière n'est détruite.
router.delete('/:id', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (user.deleted_at) return res.status(409).json({ error: 'Utilisateur déjà supprimé' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte' });
  db.prepare(`UPDATE users SET deleted_at=datetime('now'), is_active=0, updated_at=datetime('now') WHERE id=?`).run(user.id);
  db.prepare('DELETE FROM refresh_tokens WHERE user_id=?').run(user.id);
  audit(req.user, 'suppression_utilisateur', 'user', user.id, { username: user.username });
  res.json({ ok: true, status: 'supprime' });
});

// Création d'un compte (administrateur) : nom complet + numéro de caisse + photo.
router.post('/', requireRole('administrateur'), (req, res) => {
  const { username, password, fullName, email, role, unitId, numCaisse, mustChangePassword } = req.body || {};
  if (!username || !password || !fullName || !role) {
    return res.status(400).json({ error: 'Champs obligatoires : username, password, fullName, role' });
  }
  if (password.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères' });
  const db = getDb();
  const roleRow = db.prepare('SELECT id, code FROM roles WHERE code=?').get(role);
  if (!roleRow) return res.status(400).json({ error: 'Rôle invalide' });
  // Un PDG ne peut pas être créé par cette interface de création (supervision protégée).
  if (ROLES_BLOQUES[roleRow.code]) {
    return res.status(403).json({ error: `Le rôle ${roleRow.code} ne peut être affecté que par l'initialisation de l'application` });
  }
  try {
    const info = db.prepare(
      `INSERT INTO users (username, password_hash, full_name, email, role_id, unit_id, num_caisse, must_change_password)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run(username, bcrypt.hashSync(password, 10), fullName, email || null, roleRow.id, unitId || null, numCaisse || null, mustChangePassword ? 1 : 1);
    // Première connexion : réinitialisation obligatoire du mot de passe.
    audit(req.user, 'creation_utilisateur', 'user', info.lastInsertRowid, { username, role, numCaisse });
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'Utilisateur déjà existant (nom d\'utilisateur déjà pris)' });
  }
});

// Modification / désactivation
router.put('/:id', requireRole('administrateur'), (req, res) => {
  const { fullName, email, role, unitId, isActive, password, numCaisse } = req.body || {};
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  const fields = [];
  const args = [];
  if (fullName !== undefined) { fields.push('full_name=?'); args.push(fullName); }
  if (email !== undefined) { fields.push('email=?'); args.push(email); }
  if (isActive !== undefined) { fields.push('is_active=?'); args.push(isActive ? 1 : 0); }
  if (role !== undefined) {
    const roleRow = db.prepare('SELECT id, code FROM roles WHERE code=?').get(role);
    if (roleRow) {
      if (ROLES_BLOQUES[roleRow.code]) {
        return res.status(403).json({ error: `Le rôle ${roleRow.code} est protégé et ne peut pas être affecté ici` });
      }
      fields.push('role_id=?'); args.push(roleRow.id);
    }
  }
  if (unitId !== undefined) { fields.push('unit_id=?'); args.push(unitId); }
  if (numCaisse !== undefined) { fields.push('num_caisse=?'); args.push(numCaisse); }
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

// Photo de profil (caissier ou admin — l'utilisateur lui-même ou un admin)
router.put('/:id/photo', (req, res) => {
  const { profilePhoto } = req.body || {};
  if (!profilePhoto) return res.status(400).json({ error: 'photo manquante' });
  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  // Un utilisateur peut modifier sa propre photo ; l'admin peut modifier celle de tout utilisateur.
  if (req.user.role_code !== 'administrateur' && req.user.id !== Number(req.params.id)) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  db.prepare('UPDATE users SET profile_photo=?, updated_at=datetime(\'now\') WHERE id=?').run(profilePhoto, req.params.id);
  audit(req.user, 'photo_profil', 'user', req.params.id, { profilePhoto });
  res.json({ ok: true, profilePhoto });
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
