const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { getDb } = require('../db/database');
const { authenticate, signTokens } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.LOGIN_RATE_MAX || '100000', 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Veuillez réessayer plus tard.' },
});

router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Identifiants requis' });
  const db = getDb();
  const user = db.prepare(
    `SELECT u.*, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.username = ?`
  ).get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Identifiants incorrects' });
  }
  if (!user.is_active) return res.status(403).json({ error: 'Compte désactivé' });
  db.prepare('UPDATE users SET last_login_at = datetime(\'now\') WHERE id = ?').run(user.id);
  audit(user, 'connexion', 'user', user.id, { username });
  const { accessToken, refreshToken } = signTokens(user);
  res.json({
    accessToken, refreshToken,
    user: {
      id: user.id, username: user.username, full_name: user.full_name,
      role_code: user.role_code, unit_id: user.unit_id, email: user.email,
      must_change_password: user.must_change_password,
      permissions: require('../services/userPermissions').effective(user, db),
    },
  });
});

router.post('/refresh', (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ error: 'Refresh token requis' });
  try {
    const jwt = require('jsonwebtoken');
    const config = require('../config');
    const payload = jwt.verify(refreshToken, config.jwtSecret);
    if (payload.type !== 'refresh') throw new Error('bad type');
    const hash = require('crypto').createHash('sha256').update(refreshToken).digest('hex');
    const db = getDb();
    const row = db.prepare('SELECT id, revoked FROM refresh_tokens WHERE token_hash = ?').get(hash);
    if (!row || row.revoked) return res.status(401).json({ error: 'Session invalidée' });
    const user = db.prepare('SELECT u.*, r.code AS role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.is_active=1').get(payload.sub);
    if (!user || user.deleted_at || (payload.av || 0) !== user.auth_version) return res.status(401).json({ error: 'Compte inactif ou session révoquée' });
    const tokens = signTokens(user);
    db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE token_hash=?').run(hash);
    res.json(tokens);
  } catch (e) {
    console.error('[auth/refresh] Erreur détaillée :', e.message);
    res.status(401).json({ error: 'Refresh token invalide' });
  }
});

router.post('/logout', authenticate, (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken) {
    const hash = require('crypto').createHash('sha256').update(refreshToken).digest('hex');
    getDb().prepare('UPDATE refresh_tokens SET revoked=1 WHERE token_hash=?').run(hash);
  }
  audit(req.user, 'deconnexion', 'user', req.user.id);
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => {
  res.json({
    id: req.user.id, username: req.user.username, full_name: req.user.full_name,
    email: req.user.email, role_code: req.user.role_code, unit_id: req.user.unit_id,
    num_caisse: req.user.num_caisse || null, profile_photo: req.user.profile_photo || null,
    must_change_password: req.user.must_change_password,
    last_login_at: req.user.last_login_at || null,
    permissions: require('../services/userPermissions').effective(req.user),
  });
});

router.post('/change-password', authenticate, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  // Règle de sécurité : un changement de mot de passe autonome est autorisé
  // UNIQUEMENT lors d'une réinitialisation admin (première connexion ou reset).
  // Sinon, l'utilisateur doit SAUCER une demande de changement à l'administrateur.
  if (!req.user.must_change_password) {
    return res.status(403).json({
      error: 'Tout changement de mot de passe doit être demandé à l\'administrateur (réinitialisation).',
      code: 'ADMIN_RESET_REQUIRED',
    });
  }
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères' });
  }
  const db = getDb();
  if (!bcrypt.compareSync(currentPassword || '', req.user.password_hash)) {
    return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  try {
    db.transaction(() => {
      const current = db.prepare('SELECT password_hash,auth_version FROM users WHERE id=? AND is_active=1 AND deleted_at IS NULL').get(req.user.id);
      if (!current || current.password_hash !== req.user.password_hash || current.auth_version !== req.user.auth_version) {
        throw Object.assign(new Error('La session ou le mot de passe a changé ; reconnectez-vous'), { code: 'AUTH_CHANGED' });
      }
      db.prepare(`UPDATE users SET password_hash=?, must_change_password=0, recovery_password_change_required=0, updated_at=datetime('now') WHERE id=?`).run(hash, req.user.id);
      require('../services/sessionRevocation').revokeSessions(db, req.user.id);
      audit(req.user, 'changement_mot_de_passe', 'user', req.user.id);
    }).immediate();
  } catch (e) {
    if (e.code === 'AUTH_CHANGED') return res.status(409).json({error:e.message});
    throw e;
  }
  res.json({ ok: true, reconnectRequired: true });
});

// Fonction réservée au compte admin existant ; aucun compte n'est créé ou remplacé.
const adminPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Trop de tentatives, réessayez plus tard.' },
});
router.post('/admin-password', authenticate, adminPasswordLimiter, (req, res) => {
  if (req.user.username !== 'admin' || req.user.role_code !== 'administrateur') {
    return res.status(403).json({ error: 'Réservé au compte administrateur principal' });
  }
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string' ||
      newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return res.status(400).json({ error: 'Mot de passe invalide (8 caractères minimum, 72 octets maximum)' });
  }
  if (newPassword !== confirmPassword) return res.status(400).json({ error: 'La confirmation ne correspond pas' });
  if (!bcrypt.compareSync(currentPassword, req.user.password_hash)) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
  if (bcrypt.compareSync(newPassword, req.user.password_hash)) return res.status(400).json({ error: 'Choisissez un mot de passe différent' });
  const hash = bcrypt.hashSync(newPassword, 10), db = getDb();
  try { db.transaction(() => {
    // Contrôle à nouveau dans la transaction si le mot de passe a changé entre-temps.
    const current = db.prepare('SELECT password_hash,auth_version FROM users WHERE id=? AND is_active=1 AND deleted_at IS NULL').get(req.user.id);
    if (!current || current.password_hash !== req.user.password_hash || current.auth_version !== req.user.auth_version) {
      throw Object.assign(new Error('La session ou le mot de passe a changé ; reconnectez-vous'), { code: 'AUTH_CHANGED' });
    }
    db.prepare("UPDATE users SET password_hash=?,must_change_password=0,recovery_password_change_required=0,auth_version=auth_version+1,updated_at=datetime('now') WHERE id=?").run(hash, req.user.id);
    db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=?').run(req.user.id);
    audit(req.user, 'changement_mot_de_passe_admin', 'user', req.user.id);
  }).immediate(); } catch (e) {
    if (e.code === 'AUTH_CHANGED') return res.status(409).json({ error: e.message });
    throw e;
  }
  return res.json({ ok: true, reconnectRequired: true });
});

module.exports = router;
