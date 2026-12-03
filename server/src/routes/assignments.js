const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope } = require('../services/scoping');
const { audit } = require('../services/businessRules');
const { alertAssignmentChange } = require('../services/alerts');
const { generateDailyCollections } = require('../services/businessRules');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('assignments'));

// Historique des affectations (sauf suppression administrateur auditée).
router.get('/', (req, res) => {
  const db = getDb();
  const { vehicleId, driverId, q } = req.query;
  const where = [];
  const args = [];
  // Isolement : un responsable d'unité / un caissier ne voit que les
  // affectations dont le chauffeur ET le véhicule sont dans sa propre unité.
  // En cas de transfert historique, ne pas divulguer l'autre unité.
  const scope = scopeClause(req.user, 'd');
  if (scope.clause === '1=0') where.push('1=0');
  else if (scope.clause) {
    where.push(`(d.unit_id = ? AND v.unit_id = ?)`);
    args.push(...scope.args, ...scope.args);
  }
  if (vehicleId) { where.push('va.vehicle_id = ?'); args.push(vehicleId); }
  if (driverId) { where.push('va.driver_id = ?'); args.push(driverId); }
  const rows = db.prepare(
    `SELECT va.*, v.registration, v.brand, v.model, v.vehicle_identifier,
            d.last_name, d.first_name, d.matricule,
            u.full_name AS done_by_name,
            un.name AS unit_name
     FROM vehicle_assignments va
     JOIN vehicles v ON v.id = va.vehicle_id
     JOIN drivers d ON d.id = va.driver_id
     LEFT JOIN users u ON u.id = va.done_by
     LEFT JOIN units un ON un.id = d.unit_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY va.start_at DESC`
  ).all(...args);
  res.json(rows);
});

// Affectation (ou remplacement) — règles :
//  * un véhicule ne peut avoir deux affectations se chevauchant ;
//  * un chauffeur ne peut être affecté à deux véhicules simultanément ;
//  * toute modification ferme l'affectation précédente sans perte d'historique.
router.post('/', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { note } = req.body || {};
  const vehicleId = Number(req.body?.vehicleId), driverId = Number(req.body?.driverId);
  if (!Number.isSafeInteger(vehicleId) || vehicleId <= 0 || !Number.isSafeInteger(driverId) || driverId <= 0) return res.status(400).json({ error: 'Véhicule et chauffeur obligatoires' });
  const db = getDb();
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id=?').get(vehicleId);
  const driver = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!vehicle) return res.status(404).json({ error: 'Véhicule introuvable' });
  if (!driver) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (!inScope(req.user, vehicle)) {
    return res.status(403).json({ error: 'Vous ne pouvez affecter que les véhicules de votre unité' });
  }
  if (!inScope(req.user, driver)) {
    return res.status(403).json({ error: 'Vous ne pouvez affecter que les chauffeurs de votre unité' });
  }

  // Précision milliseconde : la fin d'affectation doit pouvoir coïncider avec le début
  // de la nouvelle affectation sans violer la contrainte d'intégrité.
  const now = new Date(Date.now() + 1).toISOString().replace('T', ' ').slice(0, 23);
  const tx = db.transaction(() => {
    // Revoir les unités après verrouillage, en cas de transfert concurrent.
    const currentVehicle = db.prepare('SELECT * FROM vehicles WHERE id=?').get(vehicleId);
    const currentDriver = db.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
    if (!currentVehicle || !currentDriver || !inScope(req.user,currentVehicle) || !inScope(req.user,currentDriver)) {
      throw Object.assign(new Error('Périmètre de l’affectation modifié'), {code:'SCOPE_CHANGED'});
    }
    // Recherche d'une affectation active actuelle du véhicule pour fermeture propre.
    const activeForVehicle = db.prepare(
      `SELECT * FROM vehicle_assignments WHERE vehicle_id=? AND end_at IS NULL`
    ).get(vehicleId);
    if (activeForVehicle) {
      // Si le chauffeur est le même et l'affectation est déjà active : aucune nouvelle ligne.
      if (activeForVehicle.driver_id === driverId) {
        throw Object.assign(new Error('Ce chauffeur est déjà affecté à ce véhicule'), { code: 'DUP' });
      }
      const previousDriver = db.prepare('SELECT * FROM drivers WHERE id=?').get(activeForVehicle.driver_id);
      if (!inScope(req.user, previousDriver)) throw Object.assign(new Error('Ancien chauffeur hors de votre unité : intervention globale requise'), {code:'SCOPE_CHANGED'});
      db.prepare(`UPDATE vehicle_assignments SET end_at=? WHERE id=? AND end_at IS NULL`).run(now, activeForVehicle.id);
      // Détacher uniquement l'ancien chauffeur de ce véhicule ; préserver les
      // notes et l'auteur de l'affectation d'origine dans son historique.
      db.prepare(`UPDATE drivers SET vehicle_id=NULL, updated_at=datetime('now') WHERE id=? AND vehicle_id=?`)
        .run(activeForVehicle.driver_id, vehicleId);
    }

    // 2) Vérifier qu'le chauffeur n'a pas d'autre affectation active.
    const activeForDriver = db.prepare(
      `SELECT * FROM vehicle_assignments WHERE driver_id=? AND end_at IS NULL`
    ).get(driverId);
    if (activeForDriver && activeForDriver.vehicle_id !== vehicleId) {
      throw Object.assign(new Error('Ce chauffeur est déjà affecté à un autre véhicule'), { code: 'CONFLICT_DRIVER' });
    }

    // 3) Nouvelle affectation.
    const info = db.prepare(
      `INSERT INTO vehicle_assignments (vehicle_id, driver_id, start_at, done_by, note) VALUES (?,?,?,?,?)`
    ).run(vehicleId, driverId, now, req.user.id, note || null);

    // 4) Mise à jour des fiches courantes.
    db.prepare(`UPDATE vehicles SET current_driver_id=?, updated_at=datetime('now') WHERE id=?`).run(driverId, vehicleId);
    db.prepare(`UPDATE drivers SET vehicle_id=?, updated_at=datetime('now') WHERE id=?`).run(vehicleId, driverId);

    audit(req.user, 'changement_affectation', 'vehicle_assignment', info.lastInsertRowid,
      { vehicleId, driverId, note, previous: activeForVehicle ? activeForVehicle.id : null });

    // 5) Recalcul des échéances du jour (remplacement pris en compte dans les recettes).
    generateDailyCollections(db, now.slice(0, 10));
    return info.lastInsertRowid;
  });

  try {
    const id = tx.immediate();
    const row = db.prepare(
      `SELECT va.*, v.registration, d.matricule, d.last_name, d.first_name, d.unit_id AS driver_unit_id
       FROM vehicle_assignments va JOIN vehicles v ON v.id=va.vehicle_id JOIN drivers d ON d.id=va.driver_id
       WHERE va.id=?`
    ).get(id);
    alertAssignmentChange(db, row);
    res.status(201).json({ id });
  } catch (e) {
    if (e.code === 'SCOPE_CHANGED') return res.status(403).json({error:e.message});
    if (e.code === 'DUP') return res.status(409).json({ error: e.message });
    if (e.code === 'CONFLICT_DRIVER') return res.status(409).json({ error: e.message });
    res.status(400).json({ error: e.message || 'Affectation impossible' });
  }
});

// Clôture manuelle d'une affectation (fin à une date donnée).
router.post('/:id/close', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { endAt, note } = req.body || {};
  if (!endAt) return res.status(400).json({ error: 'Date de fin obligatoire' });
  const db = getDb();
  const a = db.prepare(
    `SELECT va.*, v.unit_id AS vehicle_unit_id, d.unit_id AS driver_unit_id
     FROM vehicle_assignments va JOIN vehicles v ON v.id=va.vehicle_id JOIN drivers d ON d.id=va.driver_id
     WHERE va.id=?`
  ).get(req.params.id);
  if (!a) return res.status(404).json({ error: 'Affectation introuvable' });
  if (a.end_at) return res.status(409).json({ error: 'Affectation déjà clôturée' });
  if (!inScope(req.user, {unit_id:a.vehicle_unit_id}) || !inScope(req.user, {unit_id:a.driver_unit_id})) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const closed = db.transaction(() => {
    // Recontrôler unités et état après verrouillage, puis fermer et détacher
    // uniquement les fiches qui pointent encore vers cette affectation.
    const fresh = db.prepare(`SELECT va.end_at, v.unit_id AS vu, d.unit_id AS du
      FROM vehicle_assignments va JOIN vehicles v ON v.id=va.vehicle_id JOIN drivers d ON d.id=va.driver_id WHERE va.id=?`).get(a.id);
    if (!fresh || fresh.end_at) return false;
    if (!inScope(req.user,{unit_id:fresh.vu}) || !inScope(req.user,{unit_id:fresh.du})) throw Object.assign(new Error('Périmètre modifié'),{code:'SCOPE_CHANGED'});
    const result = db.prepare(`UPDATE vehicle_assignments SET end_at=? WHERE id=? AND end_at IS NULL`).run(endAt,a.id);
    if (!result.changes) return false;
    db.prepare(`UPDATE vehicles SET current_driver_id=NULL, updated_at=datetime('now') WHERE id=? AND current_driver_id=?`).run(a.vehicle_id,a.driver_id);
    db.prepare(`UPDATE drivers SET vehicle_id=NULL, updated_at=datetime('now') WHERE id=? AND vehicle_id=?`).run(a.driver_id,a.vehicle_id);
    audit(req.user, 'clôture_affectation', 'vehicle_assignment', a.id, { endAt, note: note || null });
    return true;
  });
  try {
    if (!closed.immediate()) return res.status(409).json({error:'Affectation déjà clôturée ou modifiée'});
  } catch(e) {
    if (e.code === 'SCOPE_CHANGED') return res.status(403).json({error:e.message});
    throw e;
  }
  res.json({ ok: true });
});

// Suppression irréversible, protégée et auditée. Jamais de cascade métier.
router.delete('/:id', requireRole('administrateur'), (req, res) => {
  const id = Number(req.params.id);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({error:'Identifiant invalide'});
  if (reason.length < 3 || reason.length > 1000) return res.status(400).json({error:'Motif obligatoire (3 à 1000 caractères)'});
  if (req.body?.confirm !== 'SUPPRIMER') return res.status(400).json({error:'Confirmation explicite obligatoire'});
  const db = getDb();
  const stop = msg => { throw Object.assign(new Error(msg), {code:'DELETE_BLOCKED'}); };
  const run = db.transaction(() => {
    const a = db.prepare(`SELECT va.*, v.registration, v.vehicle_identifier, v.current_driver_id,
      d.matricule, d.last_name, d.first_name, d.vehicle_id AS driver_vehicle_id
      FROM vehicle_assignments va JOIN vehicles v ON v.id=va.vehicle_id
      JOIN drivers d ON d.id=va.driver_id WHERE va.id=?`).get(id);
    if (!a) throw Object.assign(new Error('Affectation introuvable'), {code:'NOT_FOUND'});
    const expected = req.body?.expected;
    if (!expected || expected.vehicleId !== a.vehicle_id || expected.driverId !== a.driver_id || expected.startAt !== a.start_at || expected.endAt !== a.end_at) stop('Affectation modifiée depuis son affichage : actualisez la liste avant de réessayer.');
    // generateDailyCollections peut recalculer n'importe quelle date et retomber
    // sur la fiche courante. Blocage volontairement prudent sans borne de date.
    const payments = db.prepare('SELECT 1 FROM payments WHERE driver_id=? OR vehicle_id=? LIMIT 1').get(a.driver_id,a.vehicle_id);
    const collections = db.prepare('SELECT 1 FROM daily_collections WHERE driver_id=? OR vehicle_id=? LIMIT 1').get(a.driver_id,a.vehicle_id);
    if (payments || collections) stop('Suppression bloquée : des versements ou échéances existent pour ce chauffeur ou ce véhicule. Leur historique pourrait être modifié.');
    // Toute nouvelle clé étrangère vers cette table bloque par défaut, quel que
    // soit son mode ON DELETE : aucune cascade ou SET NULL n'est autorisée.
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    for (const {name} of tables) {
      const quoted = '"' + name.replace(/"/g, '""') + '"';
      for (const fk of db.prepare(`PRAGMA foreign_key_list(${quoted})`).all()) {
        if (fk.table !== 'vehicle_assignments') continue;
        if (fk.to && fk.to !== 'id') stop('Suppression bloquée : référence liée non vérifiable.');
        const column = '"' + fk.from.replace(/"/g, '""') + '"';
        if (db.prepare(`SELECT 1 FROM ${quoted} WHERE ${column}=? LIMIT 1`).get(id)) stop('Suppression bloquée : des données liées à cette affectation existent.');
      }
    }
    if (!a.end_at) {
      if (a.current_driver_id !== a.driver_id || a.driver_vehicle_id !== a.vehicle_id) stop('Suppression bloquée : les fiches actuelles ne correspondent pas à cette affectation.');
      db.prepare("UPDATE vehicles SET current_driver_id=NULL, updated_at=datetime('now') WHERE id=? AND current_driver_id=?").run(a.vehicle_id,a.driver_id);
      db.prepare("UPDATE drivers SET vehicle_id=NULL, updated_at=datetime('now') WHERE id=? AND vehicle_id=?").run(a.driver_id,a.vehicle_id);
    }
    // Audit et suppression dans la même transaction : les deux ou aucun.
    audit(req.user, 'suppression_definitive_affectation', 'vehicle_assignment', a.id,
      { reason, assignment: { id:a.id, vehicle_id:a.vehicle_id, registration:a.registration,
        vehicle_identifier:a.vehicle_identifier, driver_id:a.driver_id, matricule:a.matricule,
        last_name:a.last_name, first_name:a.first_name, start_at:a.start_at, end_at:a.end_at,
        done_by:a.done_by, note:a.note, created_at:a.created_at } });
    db.prepare('DELETE FROM vehicle_assignments WHERE id=?').run(id);
  });
  try { run.immediate(); return res.json({ok:true}); }
  catch (e) {
    if (e.code === 'NOT_FOUND') return res.status(404).json({error:e.message});
    if (e.code === 'DELETE_BLOCKED') return res.status(409).json({error:e.message});
    console.error('[assignments/delete]', e.message);
    return res.status(500).json({error:'Suppression impossible ; aucune modification enregistrée.'});
  }
});

module.exports = router;
