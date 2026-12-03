const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('settings'));

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db.prepare("SELECT key, value, updated_at FROM settings WHERE key <> 'admin_recovery_token' ORDER BY key").all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  res.json(map);
});

router.put('/:key', requireRole('administrateur', 'direction'), (req, res) => {
  // Ce secret ne peut être modifié que par la procédure interne, jamais par
  // l'API générique des paramètres (ni inscrit dans ses journaux d'audit).
  if (req.params.key.toLowerCase() === 'admin_recovery_token') return res.status(403).json({error:'Paramètre interne protégé'});
  const { value } = req.body || {};
  if (value === undefined) return res.status(400).json({ error: 'Valeur requise' });
  const db = getDb();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?,?,datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`
  ).run(req.params.key, String(value));
  audit(req.user, 'modification_parametres', 'settings', null, { key: req.params.key, value: String(value).slice(0, 120) });
  res.json({ ok: true });
});

// Récupération des comptes administrateurs (procédure sécurisée : désactivation du
// compte courant + génération d'un token de réinitialisation valable 24h).
router.post('/recover-admin', requireRole('administrateur'), (req, res) => {
  const { adminUsername, justification } = req.body || {};
  if (!adminUsername) return res.status(400).json({ error: 'Nom d\'utilisateur administrateur requis' });
  if (!justification) return res.status(400).json({ error: 'Une justification est requise pour la procédure de récupération' });
  const db = getDb();
  const admin = db.prepare(`SELECT * FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=? AND r.code='administrateur'`).get(adminUsername);
  if (!admin) return res.status(404).json({ error: 'Compte administrateur introuvable' });
  // Ne jamais réinitialiser le compte existant par le chemin historique.
  if (adminUsername === 'admin') return res.status(403).json({error:'Compte principal protégé ; utilisez son changement volontaire de mot de passe'});
  const crypto = require('crypto');
  const token = crypto.randomBytes(24).toString('hex');
  const expires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  // Le token est stocké hashé dans settings (expire après 24h, usage unique).
  db.prepare(`INSERT INTO settings (key, value) VALUES ('admin_recovery_token', ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`)
    .run(`${crypto.createHash('sha256').update(token).digest('hex')}|${expires}|${admin.id}`);
  audit(req.user, 'procédure_recupération_admin', 'user', admin.id, { justification: justification.slice(0, 200) });
  // En production l'token est transmis par canal sécurisé (email chiffré). Ici, retourné
  // une seule fois pour la démonstration/test.
  res.json({ token, expires, message: 'Token de réinitialisation généré (valable 24h). Transmettre par canal sécurisé.' });
});

router.post('/use-admin-token', requireRole('administrateur'), (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'Token et nouveau mot de passe requis' });
  }
  const db = getDb();
  const stored = db.prepare(`SELECT value FROM settings WHERE key='admin_recovery_token'`).get();
  if (!stored) return res.status(400).json({ error: 'Aucune procédure de récupération en cours' });
  const [candidate, expires, adminId] = stored.value.split('|');
  const tokenHash = require('crypto').createHash('sha256').update(String(token)).digest('hex');
  const a = Buffer.from(candidate, 'utf8'), b = Buffer.from(tokenHash, 'utf8');
  if (a.length !== b.length || !require('crypto').timingSafeEqual(a, b)) return res.status(400).json({ error: 'Token invalide' });
  if (new Date(expires) < new Date()) return res.status(400).json({ error: 'Token expiré' });
  const target = db.prepare('SELECT username FROM users WHERE id=?').get(parseInt(adminId, 10));
  if (!target || target.username === 'admin') return res.status(403).json({error:'Compte principal protégé ; réinitialisation interdite'});
  const bcrypt = require('bcryptjs');
  const id = parseInt(adminId, 10), hash = bcrypt.hashSync(newPassword, 10);
  db.transaction(() => {
    // Consommer exactement le token vérifié et refuser toute course.
    const consumed = db.prepare(`DELETE FROM settings WHERE key='admin_recovery_token' AND value=?`).run(stored.value);
    if (!consumed.changes) throw Object.assign(new Error('Jeton déjà utilisé'),{code:'TOKEN_USED'});
    db.prepare(`UPDATE users SET password_hash=?, must_change_password=1, updated_at=datetime('now') WHERE id=?`).run(hash, id);
    require('../services/sessionRevocation').revokeSessions(db,id);
    audit(null, 'reinitialisation_admin_par_token', 'user', id);
  }).immediate();
  res.json({ ok: true });
});

module.exports = router;
