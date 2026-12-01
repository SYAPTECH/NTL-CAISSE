#!/usr/bin/env node
// Procédure d'urgence locale, jamais exposée par HTTP.
// L'opérateur doit disposer d'un accès autorisé au serveur ET au fichier SQLite réel.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

function argsParse(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--reactivate') { out.reactivate = true; continue; }
    if (!['--db','--backup','--username','--operator','--reason'].includes(arg) || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('Arguments invalides');
    if (out[arg.slice(2)] !== undefined) throw new Error('Argument répété : ' + arg);
    out[arg.slice(2)] = argv[++i];
  }
  for (const k of ['db','backup','username','operator','reason']) if (!out[k]) throw new Error('Argument requis : --' + k);
  if (!path.isAbsolute(out.db) || !path.isAbsolute(out.backup)) throw new Error('Utiliser des chemins absolus pour --db et --backup');
  if (out.reason.trim().length < 10 || out.operator.trim().length < 3) throw new Error('Identité opérateur et justification explicites requises');
  return out;
}
function passwordFromTerminal() {
  if (!process.stdin.isTTY) return fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  return new Promise((resolve, reject) => {
    let secret = '';
    process.stderr.write('Nouveau mot de passe temporaire (saisie masquée) : ');
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const finish = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.removeListener('data', onData); process.stderr.write('\n'); };
    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === '\u0003') { finish(); reject(new Error('Annulé')); return; }
        if (ch === '\r' || ch === '\n') { finish(); resolve(secret); return; }
        if (ch === '\u007f' || ch === '\b') secret = secret.slice(0,-1);
        else if (ch >= ' ') secret += ch;
        if (secret.length > 256) { finish(); reject(new Error('Mot de passe trop long')); return; }
      }
    }
    process.stdin.on('data', onData);
  });
}
(async () => {
  const a = argsParse(process.argv.slice(2));
  if (!fs.existsSync(a.db) || !fs.statSync(a.db).isFile()) throw new Error('Base existante introuvable');
  if (fs.existsSync(a.backup)) throw new Error('La sauvegarde existe déjà : choisir un autre nom');
  const password = await passwordFromTerminal();
  if (password.length < 14 || Buffer.byteLength(password, 'utf8') > 72 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) throw new Error('Mot de passe : au moins 14 caractères, majuscule, minuscule et chiffre ; maximum 72 octets UTF-8');
  const db = new Database(a.db, { fileMustExist: true });
  db.pragma('foreign_keys=ON'); db.pragma('busy_timeout=5000');
  if (db.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('Contrôle d’intégrité SQLite échoué');
  const columns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!['auth_version','recovery_password_change_required'].every(c => columns.includes(c))) throw new Error('Migration 014 complète requise avant cette procédure');
  const target = db.prepare(`SELECT u.id,u.is_active,u.deleted_at FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=? AND r.code='administrateur'`).get(a.username);
  if (!target || target.deleted_at) throw new Error('Compte administrateur existant non supprimé requis');
  if (!target.is_active && !a.reactivate) throw new Error('Compte désactivé : --reactivate requiert une autorisation explicite');
  // Réservation exclusive, puis sauvegarde SQLite cohérente incluant le WAL.
  const fd = fs.openSync(a.backup, 'wx', 0o600); fs.closeSync(fd);
  try { await db.backup(a.backup); } catch (e) { fs.unlinkSync(a.backup); throw e; }
  const backup = new Database(a.backup, { readonly: true, fileMustExist: true });
  const ok = backup.pragma('quick_check', { simple: true }); backup.close();
  if (ok !== 'ok') throw new Error('Sauvegarde de sécurité invalide ; aucune modification effectuée');
  const passwordHash = bcrypt.hashSync(password, 12);
  db.transaction(() => {
    const now = db.prepare(`SELECT u.is_active,u.deleted_at,r.code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?`).get(target.id);
    if (!now || now.deleted_at || now.code !== 'administrateur' || (!now.is_active && !a.reactivate)) throw new Error('Compte modifié pendant la procédure : aucune modification');
    db.prepare(`UPDATE users SET password_hash=?, must_change_password=1, recovery_password_change_required=1, is_active=1, auth_version=auth_version+1, updated_at=datetime('now') WHERE id=?`).run(passwordHash, target.id);
    db.prepare('DELETE FROM refresh_tokens WHERE user_id=?').run(target.id);
    db.prepare(`INSERT INTO audit_logs(user_id,username,action,entity_type,entity_id,details) VALUES (NULL,?,'recuperation_admin_console','user',?,?)`)
      .run('console:' + a.operator.trim().slice(0,100), target.id, JSON.stringify({reason:a.reason.trim().slice(0,300), reactivated:!now.is_active, backup:path.basename(a.backup)}));
  }).immediate();
  db.close();
  console.log('Compte administrateur réinitialisé ; anciennes sessions révoquées, changement de mot de passe requis. Sauvegarde vérifiée : ' + a.backup);
})().catch(e => { console.error('Récupération interrompue : ' + e.message); process.exitCode = 1; });
