const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope, scopeProfile } = require('../services/scoping');
const { audit } = require('../services/businessRules');
const { attribuerIdentifiant, libererIdentifiantParEntite, identifierDeEntite } = require('../services/identifiants');
const { getMontantActif } = require('../services/paymentAmounts');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('vehicles'));

// Marques/modèles suggérés (NTL GESTION CAISSE) — liste déroulante + saisie libre.
const MARQUES_MODELES = [
  { marque: 'SUZUKI', modele: 'SPRESSO' },
  { marque: 'TOYOTA', modele: 'VITZ' },
  { marque: 'SUZUKI', modele: 'DZIRE' },
  { marque: 'SUZUKI', modele: 'CELERIO' },
];
const TYPES_AUTORISES = ['camion', 'pick-up', 'berline', 'camionnette'];
// Type de transmission autorisé : Manuelle / Automatique.
const TRANSMISSIONS_AUTORISEES = ['manuelle', 'automatique'];

// Catalogue des marques/modèles pour la liste déroulante du frontend.
router.get('/modeles', (req, res) => {
  res.json({ marques_modeles: MARQUES_MODELES, types: TYPES_AUTORISES });
});

// Vérification immédiate de disponibilité d'un identifiant (mode ajout manuel).
// Réponse : { available, error }. Vérifie le pool centralisé (anti-doublon).
router.get('/check-identifier', (req, res) => {
  const identifier = String(req.query.identifier || '').trim();
  if (!identifier) return res.json({ available: false, error: 'Identifiant requis' });
  const db = getDb();
  const row = db.prepare(
    `SELECT * FROM identifier_pool WHERE type='vehicle' AND identifier=?`
  ).get(identifier);
  if (row && row.status === 'actif') {
    return res.json({ available: false, error: `Le numéro ${identifier} est déjà attribué à un véhicule actif. Choisissez un autre numéro.` });
  }
  res.json({ available: true, error: null });
});

router.get('/', (req, res) => {
  const db = getDb();
  const { unitId, status, q } = req.query;
  // Les véhicules supprimés sont exclus des listes actives (historique conservé).
  const where = ['v.deleted_at IS NULL'];
  const args = [];
  // Isolement des données : un responsable d'unité / un caissier ne voient
  // que les véhicules de sa propre unité (sa caisse). Appliqué côté serveur.
  const scope = scopeClause(req.user, 'v');
  if (scope.clause) { where.push(scope.clause); args.push(...scope.args); }
  if (unitId) { where.push('v.unit_id = ?'); args.push(unitId); }
  if (status) { where.push('v.status = ?'); args.push(status); }
  if (q) {
    where.push('(v.registration LIKE ? OR v.vehicle_identifier LIKE ? OR v.brand LIKE ? OR v.model LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT v.*, u.name AS unit_name, d.last_name AS driver_last_name, d.first_name AS driver_first_name,
            d.matricule AS driver_matricule
     FROM vehicles v
     LEFT JOIN units u ON u.id = v.unit_id
     LEFT JOIN drivers d ON d.id = v.current_driver_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY v.registration`
  ).all(...args);
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const v = db.prepare(
    `SELECT v.*, u.name AS unit_name FROM vehicles v
     LEFT JOIN units u ON u.id = v.unit_id WHERE v.id=?`
  ).get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Véhicule introuvable' });
  // Protection : un responsable d'unité / un caissier ne peut consulter
  // qu'un véhicule de sa propre unité (sa caisse).
  if (!inScope(req.user, v)) return res.status(403).json({ error: 'Accès refusé — ce véhicule n\'appartient pas à votre unité/caisse' });
  // Même sur une fiche accessible, appliquer les périmètres aux données liées.
  const assignmentsScope = scopeClause(req.user, 'd');
  const paymentsScope = require('../services/scoping').paymentScopeClause(req.user, 'p');
  const history = db.prepare(
    `SELECT va.*, d.last_name, d.first_name, d.matricule, u.full_name AS done_by_name
     FROM vehicle_assignments va
     JOIN drivers d ON d.id = va.driver_id
     LEFT JOIN users u ON u.id = va.done_by
     WHERE va.vehicle_id=? ${assignmentsScope.clause ? `AND ${assignmentsScope.clause}` : ''} ORDER BY va.start_at DESC`
  ).all(v.id, ...assignmentsScope.args);
  const payments = db.prepare(
    `SELECT p.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name
     FROM payments p JOIN drivers d ON d.id = p.driver_id
     WHERE p.vehicle_id=? ${paymentsScope.clause ? `AND ${paymentsScope.clause}` : ''} ORDER BY p.payment_date DESC, p.payment_time DESC LIMIT 200`
  ).all(v.id, ...paymentsScope.args);
  res.json({ ...v, assignments: history, payments });
});

// L'autorisation vehicles.create est vérifiée par routePermissions. Le droit
// accordé individuellement ne modifie jamais le périmètre de l'utilisateur.
router.post('/', (req, res) => {
  const { vehicleIdentifier, registration, brand, model, type, unitId, dailyTargetAmount, observations, transmission } = req.body || {};
  if (!registration || !brand || !model) {
    return res.status(400).json({ error: 'Immatriculation, marque et modèle obligatoires' });
  }
  // Type de transmission : obligatoire pour tout nouveau véhicule.
  const transmissionVal = String(transmission || '').trim().toLowerCase();
  if (!TRANSMISSIONS_AUTORISEES.includes(transmissionVal)) {
    return res.status(400).json({ error: 'Type de transmission obligatoire. Valeurs autorisées : ' + TRANSMISSIONS_AUTORISEES.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' / ') });
  }
  const scope = scopeProfile(req.user);
  if (!scope.global && (scope.unitId == null || (unitId && Number(unitId) !== scope.unitId))) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const unitIdFinal = scope.global ? (unitId || null) : scope.unitId;
  const typeVal = req.body.type || 'camion';
  if (!TYPES_AUTORISES.includes(typeVal)) {
    return res.status(400).json({ error: 'Type de véhicule invalide. Valeurs autorisées : ' + TYPES_AUTORISES.join(', ') });
  }
  const db = getDb();
  const delegated = !['administrateur', 'direction', 'responsable_unite'].includes(req.user.role_code);
  const official = getMontantActif(db);
  if (delegated && dailyTargetAmount != null && Number(dailyTargetAmount) !== 0 && (!official || Number(dailyTargetAmount) !== Number(official.amount))) {
    return res.status(403).json({error:'La création seule ne permet pas de modifier le montant de versement'});
  }
  // Option « Autre » : persister la marque/modèle personnalisée si absente.
  let brandFinal = String(brand).trim();
  let modelFinal = String(model).trim();
  try {
    if (brandFinal && brandFinal.toLowerCase() !== 'autre') {
      const bExists = db.prepare('SELECT id FROM custom_brands WHERE lower(name)=lower(?)').get(brandFinal);
      if (!bExists) {
        db.prepare('INSERT INTO custom_brands (name) VALUES (?)').run(brandFinal);
      }
    }
    if (modelFinal) {
      const mExists = db.prepare('SELECT id FROM custom_models WHERE lower(name)=lower(?)').get(modelFinal);
      if (!mExists) {
        db.prepare('INSERT INTO custom_models (name) VALUES (?)').run(modelFinal);
      }
    }
  } catch (_e) { /* la persistance optionnelle ne doit pas bloquer la création */ }
  // Attribution automatique d'un identifiant unique via le pool centralisé
  // si l'utilisateur ne fournit pas d'identifiant.
  // Montant : celui fourni, sinon le montant officiel central (pas de 0).
  // Tout est transactionnel : si l'attribution de l'identifiant échoue
  // (doublon), la création du véhicule est annulée (rollback) — aucune ligne
  // partielle n'est laissée.
  try {
    const tx = db.transaction(() => {
      const central = getMontantActif(db);
      if (delegated && dailyTargetAmount != null && Number(dailyTargetAmount) !== 0 && (!central || Number(dailyTargetAmount) !== Number(central.amount))) {
        throw Object.assign(new Error('Le montant officiel a changé ; actualisez la page'), {code:'TARGET_CHANGED'});
      }
      const target = dailyTargetAmount !== undefined && dailyTargetAmount !== null && Number(dailyTargetAmount) > 0
        ? Number(dailyTargetAmount)
        : (central ? central.amount : 0);
      const vehInfo = db.prepare(
        `INSERT INTO vehicles (vehicle_identifier, registration, brand, model, type, unit_id, daily_target_amount, observations, transmission)
         VALUES ('(auto)',?,?,?,?,?,?,?,?)`
      ).run(registration, brandFinal, modelFinal, typeVal, unitIdFinal, target, observations || null, transmissionVal);
      const vehId = vehInfo.lastInsertRowid;
      // Toujours enregistrer l'identifiant dans le pool centralisé :
      // fourni explicitement (validation d'unicité) ou auto-généré.
      const identifierFinal = attribuerIdentifiant(
        db, 'vehicle', vehId, `Véhicule ${registration}`,
        vehicleIdentifier && String(vehicleIdentifier).trim() ? vehicleIdentifier : null
      );
      db.prepare('UPDATE vehicles SET vehicle_identifier=? WHERE id=?').run(identifierFinal, vehId);
      audit(req.user, 'creation_vehicule', 'vehicle', vehId, { registration, identifier: identifierFinal });
      return { vehId, identifierFinal };
    });
    const { vehId, identifierFinal } = tx.immediate();
    res.status(201).json({ id: vehId, vehicle_identifier: identifierFinal });
  } catch (e) {
    // Identifiant déjà attribué (INUSE) ou contrainte UNIQUE (identifiant ou
    // immatriculation déjà utilisé) : message explicatif, création refusée.
    if (e.code === 'TARGET_CHANGED') return res.status(409).json({error:e.message});
    if (e.code === 'INUSE') {
      return res.status(409).json({ error: `${e.message}. Choisissez un autre numéro ou utilisez l'ajout automatique.` });
    }
    if (e.code && e.code.startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: "Ce numéro de véhicule ou cette immatriculation est déjà utilisé par un autre véhicule actif. Choisissez un autre numéro ou utilisez l'ajout automatique." });
    }
    res.status(409).json({ error: 'Véhicule déjà existant (identifiant ou immatriculation déjà utilisé)' });
  }
});

router.put('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const v = db.prepare('SELECT * FROM vehicles WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Véhicule introuvable' });
  const { brand, model, type, unitId, status, dailyTargetAmount, observations, targetException, transmission } = req.body || {};
  // Gestion du montant : montant exceptionnel ou rétablissement du montant général.
  // - targetException=true  + dailyTargetAmount : marque une exception individuelle
  //   (protégée des synchronisations générales).
  // - targetException=false : rétablit le montant officiel central (supprime l'exception).
  const { getMontantActif } = require('../services/paymentAmounts');
  let targetAmount = dailyTargetAmount !== undefined ? Number(dailyTargetAmount) : v.daily_target_amount;
  let exceptionFinal = v.target_exception || 0;
  const exceptionDelta = targetException !== undefined ? (targetException ? 1 : 0) : null;
  if (exceptionDelta !== null) {
    if (exceptionDelta === 1 && targetAmount <= 0) {
      return res.status(400).json({ error: 'Un montant exceptionnel valide (> 0) est obligatoire' });
    }
    if (exceptionDelta === 0) {
      const central = getMontantActif(db);
      targetAmount = central ? central.amount : v.daily_target_amount;
    }
    exceptionFinal = exceptionDelta;
  }
  // Protection : un responsable d'unité ne peut modifier qu'un véhicule de sa propre unité.
  if (!inScope(req.user, v)) return res.status(403).json({ error: 'Accès refusé — ce véhicule n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && unitId && unitId !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  const typeFinal = type || v.type;
  if (!TYPES_AUTORISES.includes(typeFinal)) {
    return res.status(400).json({ error: `Type de véhicule invalide. Valeurs autorisées : ${TYPES_AUTORISES.join(', ')}` });
  }
  // Type de transmission : modifiable ultérieurement. Si absent, on conserve
  // la valeur existante (les anciens véhicules restent « Non renseigné »).
  const transmissionFinal = transmission !== undefined && transmission !== null
    ? String(transmission).trim().toLowerCase()
    : v.transmission;
  if (!TRANSMISSIONS_AUTORISEES.includes(transmissionFinal)) {
    return res.status(400).json({ error: 'Type de transmission invalide. Valeurs autorisées : ' + TRANSMISSIONS_AUTORISEES.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' / ') });
  }
  // L'unité ne peut être changée que par un profil global (responsable : unité forcée).
  const unitIdFinal = req.user.role_code === 'responsable_unite'
    ? req.user.unit_id
    : (unitId !== undefined ? unitId : v.unit_id);
  db.prepare(
    `UPDATE vehicles SET brand=?, model=?, type=?, unit_id=?, status=?, daily_target_amount=?, observations=?, target_exception=?, transmission=?, updated_at=datetime('now')
     WHERE id=?`
  ).run(
    brand || v.brand, model || v.model, typeFinal,
    unitIdFinal,
    status || v.status,
    targetAmount,
    observations !== undefined ? observations : v.observations,
    exceptionFinal,
    transmissionFinal,
    req.params.id
  );
  // Traçabilité de l'exception (historique clair).
  if (exceptionDelta !== null) {
    audit(req.user, exceptionDelta === 1 ? 'exception_montant_vehicule' : 'retablir_montant_general_vehicule',
      'vehicle', v.id, { oldAmount: v.daily_target_amount, newAmount: targetAmount, targetException: exceptionDelta });
  }
  audit(req.user, 'modification_vehicule', 'vehicle', v.id, { status, unitId });
  res.json({ ok: true });
});

// Suppression logique du véhicule (historique des versements et affectations conservé).
router.delete('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const v = db.prepare('SELECT * FROM vehicles WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Véhicule introuvable' });
  if (v.deleted_at) return res.status(409).json({ error: 'Véhicule déjà supprimé' });
  if (!inScope(req.user, v)) return res.status(403).json({ error: 'Accès refusé — ce véhicule n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && v.unit_id !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  // Libérer l'identifiant dans le pool (peut être réutilisé par un remplaçant).
  const oldIdent = libererIdentifiantParEntite(db, 'vehicle', v.id, req.user.username);
  // Renommer le vehicle_identifier sur la ligne supprimée pour libérer la
  // contrainte UNIQUE et permettre la réattribution immédiate de l'identifiant.
  db.prepare(`UPDATE vehicles SET deleted_at=datetime('now'), status='hors_service', updated_at=datetime('now'), vehicle_identifier=? WHERE id=?`).run(`${oldIdent || v.vehicle_identifier} (historique)`, v.id);
  // Détacher les chauffeurs affectés (historique conservé).
  db.prepare(`UPDATE drivers SET vehicle_id=NULL, updated_at=datetime('now') WHERE vehicle_id=?`).run(v.id);
  audit(req.user, 'suppression_vehicule', 'vehicle', v.id, { registration: v.registration, identifier_libere: oldIdent });
  res.json({ ok: true, status: 'supprime', identifier_libere: oldIdent });
});

// Réattribue un numéro libre à un véhicule existant sans changer ses liens.
router.post('/:id/numero-disponible', requireRole('administrateur'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  const expected = typeof req.body?.expectedIdentifier === 'string' ? req.body.expectedIdentifier : '';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isSafeInteger(id) || id <= 0 || !/^V[0-9]{3,10}$/.test(identifier) || !expected || reason.length < 3 || reason.length > 1000 || req.body?.confirm !== 'CONFIRMER') return res.status(400).json({error:'Numéro, motif et confirmation valides obligatoires.'});
  const conflict = message => { throw Object.assign(new Error(message),{code:'CONFLICT'}); };
  const tx = db.transaction(() => {
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id=? AND deleted_at IS NULL').get(id);
    if (!vehicle) conflict('Véhicule actif introuvable.');
    if (vehicle.vehicle_identifier !== expected) conflict('Le numéro a changé : actualisez la page.');
    const oldRows = db.prepare("SELECT * FROM identifier_pool WHERE type='vehicle' AND entity_id=? AND status='actif'").all(id);
    if (oldRows.length !== 1 || oldRows[0].identifier !== expected) conflict('Identifiant actuel incohérent : intervention administrative nécessaire.');
    const target = db.prepare("SELECT * FROM identifier_pool WHERE type='vehicle' AND identifier=?").get(identifier);
    if (!target || target.status !== 'disponible') conflict('Ce numéro n’est plus disponible.');
    // Des bases anciennes peuvent conserver le numéro sur une fiche supprimée.
    // Garder cette fiche et son histoire, mais libérer la contrainte UNIQUE.
    const previous = db.prepare('SELECT id,deleted_at FROM vehicles WHERE vehicle_identifier=?').get(identifier);
    let archivedIdentifier = null;
    if (previous) {
      if (!previous.deleted_at || previous.id === id) conflict('Ce numéro reste utilisé par un véhicule actif.');
      archivedIdentifier = `${identifier} (historique #${previous.id})`;
      if (db.prepare('SELECT 1 FROM vehicles WHERE vehicle_identifier=?').get(archivedIdentifier)) conflict('Conflit de numéro historique : intervention administrative nécessaire.');
      db.prepare('UPDATE vehicles SET vehicle_identifier=? WHERE id=?').run(archivedIdentifier,previous.id);
    }
    db.prepare("UPDATE identifier_pool SET status='disponible', released_at=datetime('now'), released_by=? WHERE id=? AND status='actif'").run(req.user.username,oldRows[0].id);
    db.prepare("UPDATE identifier_pool SET status='actif',entity_id=?,entity_label=?,released_at=NULL,released_by=NULL WHERE id=? AND status='disponible'").run(id,vehicle.registration,target.id);
    db.prepare("UPDATE vehicles SET vehicle_identifier=?,updated_at=datetime('now') WHERE id=?").run(identifier,id);
    db.prepare("INSERT INTO identifier_assignment_history(pool_id,type,identifier,entity_id,entity_label,assigned_by) VALUES(?,'vehicle',?,?,?,?)").run(target.id,identifier,id,vehicle.registration,req.user.username);
    audit(req.user,'reattribution_numero_vehicule','vehicle',id,{registration:vehicle.registration,old_identifier:expected,new_identifier:identifier,reason,previous_vehicle_id:previous?.id || null,previous_archived_identifier:archivedIdentifier});
    return {ok:true,old_identifier:expected,new_identifier:identifier};
  });
  try { return res.json(tx.immediate()); }
  catch (e) {
    if (e.code === 'CONFLICT') return res.status(409).json({error:e.message});
    console.error('[vehicles/numero-disponible]',e.message);
    return res.status(500).json({error:'Réattribution impossible : aucune modification enregistrée.'});
  }
});

// ---- REMPLACEMENT d'un véhicule ----
// Retire un véhicule (accidenté/brûlé/vendu/hors service) et attribue son
// numéro à un remplaçant. Historique (versements, affectations) conservé.
router.post('/:id/remplacement', requireRole('administrateur', 'direction'), (req, res) => {
  const db = getDb();
  const { motif, newVehicleId, reuseIdentifier, newIdentifier } = req.body || {};
  if (!motif || !String(motif).trim()) {
    return res.status(400).json({ error: 'Le motif du remplacement est obligatoire.' });
  }
  const oldV = db.prepare('SELECT * FROM vehicles WHERE id=? AND deleted_at IS NULL').get(req.params.id);
  if (!oldV) return res.status(404).json({ error: 'Véhicule à remplacer introuvable.' });

  if (!reuseIdentifier) {
    if (!newVehicleId) return res.status(400).json({ error: 'Un véhicule remplaçant doit être créé en premier.' });
    if (!newIdentifier) return res.status(400).json({ error: 'Veuillez fournir un nouveau numéro pour le remplaçant.' });
  }

  try {
    const tx = db.transaction(() => {
      const oldIdentifier = oldV.vehicle_identifier;
      // 1. Retirer l'ancien véhicule (soft-delete, historique conservé).
      db.prepare(`UPDATE vehicles SET deleted_at=datetime('now'), status='hors_service', updated_at=datetime('now') WHERE id=?`).run(oldV.id);
      db.prepare(`UPDATE drivers SET vehicle_id=NULL, updated_at=datetime('now') WHERE vehicle_id=?`).run(oldV.id);
      // 1b. Changer l'identifiant de l'ancien véhicule vers une valeur historique
      // (libère la valeur UNIQUE pour réutilisation par le remplaçant).
      db.prepare(`UPDATE vehicles SET vehicle_identifier=? WHERE id=?`).run(`${oldIdentifier} (historique)`, oldV.id);
      // 2. Libérer l'identifiant ancien dans le pool.
      libererIdentifiantParEntite(db, 'vehicle', oldV.id, req.user.username);
      // 3. Attribuer l'identifiant au remplaçant.
      if (reuseIdentifier) {
        attribuerIdentifiant(db, 'vehicle', newVehicleId, `Véhicule remplaçant ${oldIdentifier}`, oldIdentifier);
        db.prepare('UPDATE vehicles SET vehicle_identifier=? WHERE id=?').run(oldIdentifier, newVehicleId);
      } else {
        attribuerIdentifiant(db, 'vehicle', newVehicleId, `Véhicule remplaçant ${newIdentifier}`, newIdentifier);
        db.prepare('UPDATE vehicles SET vehicle_identifier=? WHERE id=?').run(newIdentifier, newVehicleId);
      }
      // 4. Enregistrer le remplacement.
      const repInfo = db.prepare(
        `INSERT INTO replacement_records (type, old_entity_id, old_label, old_identifier, new_entity_id, new_label, new_identifier, reuse_identifier, motif, done_by)
         VALUES ('vehicle', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(oldV.id, oldV.registration, oldIdentifier, newVehicleId, newIdentifier || oldIdentifier, newIdentifier || oldIdentifier, reuseIdentifier ? 1 : 0, motif, req.user.username);
      audit(req.user, 'remplacement_vehicule', 'vehicle', oldV.id, {
        old_identifier: oldIdentifier,
        new_vehicle_id: newVehicleId,
        new_identifier: newIdentifier || oldIdentifier,
        reuse: !!reuseIdentifier,
        motif,
      });
      return { record_id: repInfo.lastInsertRowid, old_identifier: oldIdentifier, new_identifier: newIdentifier || oldIdentifier };
    });
    const result = tx();
    res.status(200).json({ ok: true, ...result });
  } catch (e) {
    res.status(409).json({ error: 'Remplacement impossible : ' + e.message });
  }
});

module.exports = router;
