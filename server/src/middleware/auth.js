const jwt = require('jsonwebtoken');
const { getDb } = require('../db/database');
const config = require('../config');

function signTokens(user) {
  const access = jwt.sign(
    { sub: user.id, role: user.role_code, unit: user.unit_id, av: user.auth_version || 0 },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
  const refresh = jwt.sign(
    { sub: user.id, type: 'refresh', jti: require('crypto').randomUUID(), av: user.auth_version || 0 },
    config.jwtSecret,
    { expiresIn: config.refreshExpiresIn }
  );
  const hash = require('crypto').createHash('sha256').update(refresh).digest('hex');
  const db = getDb();
  db.prepare('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?,?,?)').run(
    user.id,
    hash,
    new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString()
  );
  return { accessToken: access, refreshToken: refresh };
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentification requise' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.type === 'refresh') return res.status(401).json({ error: 'Un jeton d’accès est requis' });
    const db = getDb();
    const user = db.prepare(
      `SELECT u.*, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`
    ).get(payload.sub);
    if (!user) return res.status(401).json({ error: 'Compte inactif ou inexistant' });
    if ((payload.av || 0) !== user.auth_version) return res.status(401).json({ error: 'Session révoquée' });
    const recoveryPaths = ['/api/auth/me', '/api/auth/change-password', '/api/auth/admin-password', '/api/auth/logout'];
    const restricted = user.recovery_password_change_required || user.must_change_password;
    if (restricted && !recoveryPaths.includes(req.originalUrl.split('?')[0])) {
      return res.status(403).json({ error: 'Changement de mot de passe requis', code: user.recovery_password_change_required ? 'RECOVERY_PASSWORD_CHANGE_REQUIRED' : 'PASSWORD_CHANGE_REQUIRED' });
    }
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

// Contrôle des accès côté serveur (jamais seulement masqué en UI).
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
    if (!roles.includes(req.user.role_code)) {
      return res.status(403).json({ error: 'Permission refusée pour ce rôle' });
    }
    next();
  };
}

// Vérifie que l'utilisateur possède une permission granulaire (si configurée).
function requirePermission(code) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
    const db = getDb();
    const row = db.prepare(
      `SELECT 1 FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       JOIN roles r ON r.id = rp.role_id
       WHERE r.code = ? AND p.code = ?`
    ).get(req.user.role_code, code);
    if (!row) return res.status(403).json({ error: `Permission manquante : ${code}` });
    next();
  };
}

// Rôles en lecture seule (supervision). Interdit toute mutation côté serveur,
// même indirecte — la sécurité ne repose pas sur le frontend.
const READ_ONLY_ROLES = new Set(['pdg']);
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
function blockReadOnly(req, res, next) {
  if (!req.user) return next();
  if (READ_ONLY_ROLES.has(req.user.role_code) && MUTATION_METHODS.has(req.method)) {
    return res.status(403).json({ error: 'Accès en lecture seule : toute modification est interdite pour ce profil' });
  }
  next();
}

module.exports = { authenticate, requireRole, requirePermission, blockReadOnly, signTokens };
