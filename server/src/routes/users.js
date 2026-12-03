const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { audit } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('users'));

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
  if (!require('../services/userPermissions').isPrincipal(req.user)) return res.status(403).json({error:'Réservé au compte administrateur principal'});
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
  const profile=require('../services/scoping').scopeProfile(req.user);
  const scoped = profile.global ? '' : profile.unitId == null ? ' AND 1=0' : ' AND u.unit_id=?';
  const args = !profile.global && profile.unitId != null ? [profile.unitId] : [];
  const rows = db.prepare(
    `SELECT u.id, u.username, u.full_name, u.email, r.code AS role_code, r.name AS role_name,
            u.unit_id, un.name AS unit_name, u.num_caisse, u.profile_photo,
            u.is_active, u.must_change_password, u.last_login_at, u.created_at
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN units un ON un.id = u.unit_id
     WHERE u.deleted_at IS NULL ${scoped}
     ORDER BY u.id`
  ).all(...args);
  res.json(rows);
});

// Prototype local : seul le compte admin existant gère les autorisations.
const principalOnly = (req,res,next) => require('../services/userPermissions').isPrincipal(req.user) ? next() : res.status(403).json({error:'Réservé au compte administrateur principal'});
const permissionRevision = db => db.prepare('SELECT version FROM permission_revision WHERE id=1').get().version;
function requireRevision(req,res,next) {
  if(!Number.isSafeInteger(req.body?.expectedRevision) || req.body.expectedRevision<0) return res.status(428).json({error:'Version des autorisations obligatoire ; rechargez la page'});
  next();
}
function assertRevision(db,expected) {
  if(permissionRevision(db)!==expected) throw Object.assign(new Error('Les autorisations ont changé ; rechargez avant de réessayer'),{code:'PERMISSIONS_CONFLICT'});
}

// Valeurs par fonction ; les personnalisations individuelles restent intactes.
router.get('/roles/:roleId/permissions', principalOnly, (req,res) => {
  const db=getDb(), role=db.prepare('SELECT id,code,name FROM roles WHERE id=?').get(req.params.roleId);
  if(!role)return res.status(404).json({error:'Fonction introuvable'});
  const {DEFINITIONS,roleDefault}=require('../services/userPermissions');
  const overrides=db.prepare('SELECT count(*) n FROM user_permission_overrides o JOIN users u ON u.id=o.user_id WHERE u.role_id=? AND u.deleted_at IS NULL').get(role.id).n;
  res.set('Cache-Control','no-store, private');
  res.json({role,revision:permissionRevision(db),permissions:DEFINITIONS.map(d=>({code:d.code,label:d.label,allowed:roleDefault(role.code,d.code,db)})),individualOverrides:overrides,
    history:db.prepare('SELECT h.*,u.username AS actor FROM role_permission_history h JOIN users u ON u.id=h.changed_by WHERE h.role_id=? ORDER BY h.id DESC LIMIT 100').all(role.id)});
});
router.put('/roles/:roleId/permissions', principalOnly, requireRevision, (req,res) => {
  const db=getDb(), role=db.prepare('SELECT id,code,name FROM roles WHERE id=?').get(req.params.roleId), submitted=req.body?.permissions;
  if(!role)return res.status(404).json({error:'Fonction introuvable'});
  const {DEFINITIONS,roleDefault}=require('../services/userPermissions'), known=new Set(DEFINITIONS.map(d=>d.code));
  if(!submitted || typeof submitted!=='object' || Array.isArray(submitted) || !Object.keys(submitted).length) return res.status(400).json({error:'Liste de permissions invalide'});
  for(const [code,val] of Object.entries(submitted)) if(!known.has(code)||typeof val!=='boolean')return res.status(400).json({error:'Permission ou valeur invalide'});
  let changes;
  try { changes=db.transaction(()=>{assertRevision(db,req.body.expectedRevision);let n=0;for(const [code,val] of Object.entries(submitted)){
    const before=roleDefault(role.code,code,db);if(before===val)continue;
    db.prepare("INSERT INTO role_permission_defaults(role_id,permission_code,allowed,updated_by,updated_at) VALUES(?,?,?,?,datetime('now')) ON CONFLICT(role_id,permission_code) DO UPDATE SET allowed=excluded.allowed,updated_by=excluded.updated_by,updated_at=excluded.updated_at").run(role.id,code,val?1:0,req.user.id);
    db.prepare('INSERT INTO role_permission_history(role_id,permission_code,previous_allowed,new_allowed,changed_by) VALUES(?,?,?,?,?)').run(role.id,code,before?1:0,val?1:0,req.user.id);n++;
  }if(n)db.prepare('UPDATE permission_revision SET version=version+1 WHERE id=1').run();audit(req.user,'modification_permissions_fonction','role',role.id,{changes:n});return n}).immediate(); }
  catch(e){if(e.code==='PERMISSIONS_CONFLICT')return res.status(409).json({error:e.message,revision:permissionRevision(db)});throw e}
  res.json({ok:true,changes,revision:permissionRevision(db),individualOverridesPreserved:true});
});

// Droits individuels : uniquement le principal, jamais une auto-attribution.
router.get('/:id/permissions', principalOnly, (req, res) => {
  const db = getDb();
  const target = db.prepare(`SELECT u.id,u.username,u.full_name,r.code AS role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.deleted_at IS NULL`).get(req.params.id);
  if (!target) return res.status(404).json({error:'Utilisateur introuvable'});
  const { DEFINITIONS, allowed, roleDefault, isPrincipal } = require('../services/userPermissions');
  const overrides=new Map(db.prepare('SELECT permission_code,allowed FROM user_permission_overrides WHERE user_id=?').all(target.id).map(o=>[o.permission_code,o.allowed===1]));
  res.set('Cache-Control','no-store, private');
  res.json({user:target, revision:permissionRevision(db), permissions:DEFINITIONS.map(d=>({code:d.code,label:d.label,allowed:allowed(target,d.code,db),roleAllowed:true,roleDefault:roleDefault(target.role_code,d.code,db),customized:overrides.has(d.code),locked:isPrincipal(target)})),
    history: db.prepare(`SELECT h.*, u.username AS actor FROM user_permission_history h JOIN users u ON u.id=h.changed_by WHERE h.target_user_id=? ORDER BY h.id DESC LIMIT 100`).all(target.id)});
});
router.put('/:id/permissions', principalOnly, requireRevision, (req, res) => {
  const db = getDb(), submitted = req.body && req.body.permissions;
  if (!submitted || typeof submitted !== 'object' || Array.isArray(submitted)) return res.status(400).json({error:'Liste de permissions invalide'});
  const target = db.prepare(`SELECT u.id,u.username,r.code AS role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.deleted_at IS NULL`).get(req.params.id);
  if (!target) return res.status(404).json({error:'Utilisateur introuvable'});
  const { DEFINITIONS, allowed, isPrincipal }=require('../services/userPermissions');
  if (isPrincipal(target) || target.id===req.user.id) return res.status(403).json({error:'Les droits du compte principal sont protégés'});
  const dict=Object.fromEntries(DEFINITIONS.map(d=>[d.code,d]));
  for(const [code,val] of Object.entries(submitted)){
    if (!dict[code] || typeof val !== 'boolean') return res.status(400).json({error:'Permission ou valeur invalide : '+code});
  }
  let result;
  try { result = db.transaction(()=>{
    assertRevision(db,req.body.expectedRevision);
    let changes=0;
    for(const [code,val] of Object.entries(submitted)){
      const before=allowed(target,code,db);
      const existing=db.prepare('SELECT allowed FROM user_permission_overrides WHERE user_id=? AND permission_code=?').get(target.id,code);
      if(existing && (existing.allowed===1)===val)continue;
      db.prepare(`INSERT INTO user_permission_overrides(user_id,permission_code,allowed,updated_by,updated_at) VALUES (?,?,?,?,datetime('now')) ON CONFLICT(user_id,permission_code) DO UPDATE SET allowed=excluded.allowed,updated_by=excluded.updated_by,updated_at=excluded.updated_at`).run(target.id,code,val?1:0,req.user.id);
      db.prepare(`INSERT INTO user_permission_history(target_user_id,permission_code,previous_allowed,new_allowed,changed_by) VALUES (?,?,?,?,?)`).run(target.id,code,before?1:0,val?1:0,req.user.id);changes++;
    }
    if(changes)db.prepare('UPDATE permission_revision SET version=version+1 WHERE id=1').run();
    audit(req.user,'modification_permissions_utilisateur','user',target.id,{changes});return changes;
  }).immediate(); } catch(e){if(e.code==='PERMISSIONS_CONFLICT')return res.status(409).json({error:e.message,revision:permissionRevision(db)});throw e}
  res.json({ok:true,changes:result,revision:permissionRevision(db)});
});

// Suppression logique d'un compte (administrateur) — l'historique (audit,
// versements) est conservé ; le compte disparaît des listes et ne peut plus
// se connecter. Aucune donnée financière n'est détruite.
router.delete('/:id', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (user.deleted_at) return res.status(409).json({ error: 'Utilisateur déjà supprimé' });
  if (user.username === 'admin') return res.status(403).json({ error: 'Compte administrateur principal protégé' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte' });
  const remove = db.transaction(() => {
    const activeAdmin = db.prepare(`SELECT 1 FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.is_active=1 AND u.deleted_at IS NULL AND r.code='administrateur'`).get(user.id);
    const count = db.prepare(`SELECT count(*) AS n FROM users u JOIN roles r ON r.id=u.role_id WHERE u.is_active=1 AND u.deleted_at IS NULL AND r.code='administrateur'`).get().n;
    if (activeAdmin && count <= 1) return false;
    db.prepare(`UPDATE users SET deleted_at=datetime('now'), is_active=0, updated_at=datetime('now') WHERE id=?`).run(user.id);
    require('../services/sessionRevocation').revokeSessions(db, user.id);
    audit(req.user, 'suppression_utilisateur', 'user', user.id, { username: user.username });
    return true;
  });
  if (!remove.immediate()) return res.status(409).json({error:'Le dernier administrateur actif ne peut pas être supprimé'});
  res.json({ ok: true, status: 'supprime' });
});

// Création d'un compte (administrateur) : nom complet + numéro de caisse + photo.
router.post('/', requireRole('administrateur'), (req, res) => {
  const { username, password, fullName, email, role, unitId, numCaisse, mustChangePassword } = req.body || {};
  if (!username || !password || !fullName || !role) {
    return res.status(400).json({ error: 'Champs obligatoires : username, password, fullName, role' });
  }
  if (role === 'administrateur') return res.status(403).json({error:'La création d’un autre administrateur est interdite'});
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
  if (user.username === 'admin' && ((isActive !== undefined && !isActive) || (role !== undefined && role !== 'administrateur') || password !== undefined)) return res.status(403).json({error:'Compte administrateur principal protégé'});
  if (role === 'administrateur' && user.username !== 'admin') return res.status(403).json({error:'La promotion d’un autre administrateur est interdite'});
  if (user.id === req.user.id && role !== undefined && role !== req.user.role_code) return res.status(403).json({error:'Modification de son propre rôle interdite'});
  if (role !== undefined && role !== db.prepare('SELECT code FROM roles WHERE id=?').get(user.role_id)?.code && !require('../services/userPermissions').isPrincipal(req.user)) return res.status(403).json({error:'Modification de fonction réservée au compte principal'});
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
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères' });
    fields.push('password_hash=?'); args.push(bcrypt.hashSync(password, 10));
    fields.push('must_change_password=1');
  }
  const update = db.transaction(() => {
    const activeAdmin = db.prepare(`SELECT 1 FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND u.is_active=1 AND u.deleted_at IS NULL AND r.code='administrateur'`).get(user.id);
    const removesAdmin = isActive !== undefined && !isActive || role !== undefined && role !== 'administrateur' && db.prepare('SELECT 1 FROM roles WHERE code=?').get(role);
    if (activeAdmin && removesAdmin) {
      const n = db.prepare(`SELECT count(*) AS n FROM users u JOIN roles r ON r.id=u.role_id WHERE u.is_active=1 AND u.deleted_at IS NULL AND r.code='administrateur'`).get().n;
      if (n <= 1) return false;
    }
    if (fields.length) {
      fields.push(`updated_at=datetime('now')`);
      args.push(req.params.id);
      db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id=?`).run(...args);
    }
    if (role !== undefined && db.prepare('SELECT role_id FROM users WHERE id=?').get(user.id).role_id !== user.role_id) db.prepare('UPDATE permission_revision SET version=version+1 WHERE id=1').run();
    // Un ancien jeton ne doit jamais revivre après désactivation/réactivation,
    // ni survivre au remplacement administratif d'un mot de passe.
    if (password || (isActive !== undefined && !isActive && user.is_active)) {
      require('../services/sessionRevocation').revokeSessions(db, user.id);
    }
    audit(req.user, 'modification_utilisateur', 'user', user.id, { fields });
    return true;
  });
  if (!update.immediate()) return res.status(409).json({error:'Le dernier administrateur actif ne peut pas être désactivé ou rétrogradé'});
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
  const user = db.prepare('SELECT id,username FROM users WHERE id=?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (user.username === 'admin') return res.status(403).json({error:'Utilisez le changement sécurisé du compte principal'});
  const hash = bcrypt.hashSync(newPassword, 10);
  db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash=?, must_change_password=1, updated_at=datetime('now') WHERE id=?`).run(hash, user.id);
    require('../services/sessionRevocation').revokeSessions(db, user.id);
    audit(req.user, 'reinitialisation_mot_de_passe', 'user', user.id);
  }).immediate();
  res.json({ ok: true });
});

module.exports = router;
