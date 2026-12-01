const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole } = require('../middleware/auth');
const { scopeClause, inScope } = require('../services/scoping');
const { audit } = require('../services/businessRules');
const { attribuerIdentifiant, libererIdentifiantParEntite } = require('../services/identifiants');
const { getMontantActif } = require('../services/paymentAmounts');

const router = express.Router();
router.use(authenticate);
router.use(require('../middleware/auth').blockReadOnly);
router.use(require('../services/userPermissions').routePermissions('drivers'));

// Liste des chauffeurs avec filtres (unité, statut, recherche)
// Les chauffeurs supprimés sont exclus des listes actives (historique conservé).
router.get('/', (req, res) => {
  const db = getDb();
  const { unitId, status, q } = req.query;
  const where = ['d.deleted_at IS NULL'];
  const args = [];
  // Isolement des données : un responsable d'unité / un caissier ne voient
  // que les chauffeurs de sa propre unité (sa caisse). Appliqué côté serveur.
  const scope = scopeClause(req.user, 'd');
  if (scope.clause) { where.push(scope.clause); args.push(...scope.args); }
  if (unitId) { where.push('d.unit_id = ?'); args.push(unitId); }
  if (status) { where.push('d.status = ?'); args.push(status); }
  if (q) {
    where.push('(d.matricule LIKE ? OR d.last_name LIKE ? OR d.first_name LIKE ? OR d.phone LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT d.*, u.name AS unit_name,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model
     FROM drivers d
     LEFT JOIN units u ON u.id = d.unit_id
     LEFT JOIN vehicles v ON v.id = d.vehicle_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY d.matricule`
  ).all(...args);
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const d = db.prepare(
    `SELECT d.*, u.name AS unit_name FROM drivers d
     LEFT JOIN units u ON u.id = d.unit_id WHERE d.id=?`
  ).get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  // Protection : un responsable d'unité / un caissier ne peut consulter
  // qu'un chauffeur de sa propre unité (sa caisse).
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  // Historique complet : affectations et historique des versements (jamais supprimé)
  const assignments = db.prepare(
    `SELECT va.*, v.registration, v.brand, v.model, v.vehicle_identifier,
            u.full_name AS done_by_name
     FROM vehicle_assignments va
     JOIN vehicles v ON v.id = va.vehicle_id
     LEFT JOIN users u ON u.id = va.done_by
     WHERE va.driver_id=? ORDER BY va.start_at DESC`
  ).all(d.id);
  const payments = db.prepare(
    `SELECT p.*, v.registration FROM payments p
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     WHERE p.driver_id=? ORDER BY p.payment_date DESC, p.payment_time DESC LIMIT 200`
  ).all(d.id);
  res.json({ ...d, assignments, payments });
});

// Création d'un chauffeur
router.post('/', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const { matricule, lastName, firstName, phone, unitId, vehicleId, entryDate, dailyTargetAmount, observations } = req.body || {};
  if (!lastName || !firstName || !entryDate) {
    return res.status(400).json({ error: 'Nom, prénom et date d\'entrée obligatoires' });
  }
  // Un responsable d'unité ne peut créer que pour sa propre unité.
  if (req.user.role_code === 'responsable_unite' && unitId && unitId !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  // Pour un responsable d'unité, l'unité est forcée à sa propre unité (pas d'ambiguïté).
  const unitIdFinal = req.user.role_code === 'responsable_unite'
    ? req.user.unit_id
    : (unitId || null);
  const db = getDb();
  try {
    // Attribution automatique d'un matricule CH unique via le pool centralisé
    // si l'utilisateur ne fournit pas de matricule.
    // Montant : celui fourni, sinon le montant officiel central (pas de 0).
    const central = getMontantActif(db);
    const target = dailyTargetAmount !== undefined && dailyTargetAmount !== null && Number(dailyTargetAmount) > 0
      ? Number(dailyTargetAmount)
      : (central ? central.amount : 0);
    const info = db.prepare(
      `INSERT INTO drivers (matricule, last_name, first_name, phone, unit_id, vehicle_id, entry_date, daily_target_amount, observations)
       VALUES ('(auto)',?,?,?,?,?,?,?,?)`
    ).run(lastName, firstName, phone || null, unitIdFinal, vehicleId || null,
      entryDate, target, observations || null);
    const driverId = info.lastInsertRowid;
    // Toujours enregistrer le matricule dans le pool centralisé :
    // fourni explicitement (validation d'unicité) ou auto-généré.
    const matriculeFinal = attribuerIdentifiant(
      db, 'driver', driverId, `${lastName} ${firstName}`,
      matricule && String(matricule).trim() ? matricule : null
    );
    db.prepare('UPDATE drivers SET matricule=? WHERE id=?').run(matriculeFinal, driverId);
    // Si un véhicule est attribué, création de l'affectation historique.
    if (vehicleId) {
      db.prepare(
        `INSERT INTO vehicle_assignments (vehicle_id, driver_id, start_at, done_by, note)
         VALUES (?,?,datetime('now'),?,?)`
      ).run(vehicleId, driverId, req.user.id, 'Affectation initiale');
      db.prepare(`UPDATE vehicles SET current_driver_id=?, updated_at=datetime('now') WHERE id=?`)
        .run(driverId, vehicleId);
    }
    audit(req.user, 'creation_chauffeur', 'driver', driverId, { matricule: matriculeFinal });
    res.status(201).json({ id: driverId, matricule: matriculeFinal });
  } catch (e) {
    res.status(409).json({ error: 'Matricule déjà utilisé' });
  }
});

// Modification
router.put('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const d = getDb().prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  const { lastName, firstName, phone, unitId, dailyTargetAmount, observations, status, targetException } = req.body || {};
  const db = getDb();
  // Gestion du montant : montant exceptionnel ou rétablissement du montant général.
  // - targetException=true  + dailyTargetAmount : marque une exception individuelle
  //   (protégée des synchronisations générales).
  // - targetException=false : rétablit le montant officiel central (supprime l'exception).
  const { getMontantActif } = require('../services/paymentAmounts');
  let targetAmount = dailyTargetAmount !== undefined ? Number(dailyTargetAmount) : d.daily_target_amount;
  let exceptionFinal = d.target_exception || 0;
  const exceptionDelta = targetException !== undefined ? (targetException ? 1 : 0) : null;
  if (exceptionDelta !== null) {
    if (exceptionDelta === 1 && targetAmount <= 0) {
      return res.status(400).json({ error: 'Un montant exceptionnel valide (> 0) est obligatoire' });
    }
    if (exceptionDelta === 0) {
      // Réétablissement du montant général applicable.
      const central = getMontantActif(db);
      targetAmount = central ? central.amount : d.daily_target_amount;
    }
    exceptionFinal = exceptionDelta;
  }
  // Protection : un responsable d'unité ne peut modifier qu'un chauffeur de sa propre unité.
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && unitId && unitId !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  // L'unité ne peut être changée que par un profil global (responsable : unité forcée).
  const unitIdFinal = req.user.role_code === 'responsable_unite'
    ? req.user.unit_id
    : (unitId !== undefined ? unitId : d.unit_id);
  db.prepare(
    `UPDATE drivers SET last_name=?, first_name=?, phone=?, unit_id=?, daily_target_amount=?, observations=?,
       status=?, target_exception=?, updated_at=datetime('now') WHERE id=?`
  ).run(
    lastName || d.last_name, firstName || d.first_name,
    phone !== undefined ? phone : d.phone,
    unitIdFinal,
    targetAmount,
    observations !== undefined ? observations : d.observations,
    status || d.status,
    exceptionFinal,
    req.params.id
  );
  // Traçabilité de l'exception (historique clair : ancienne valeur, nouvelle valeur, motif).
  if (exceptionDelta !== null) {
    audit(req.user, exceptionDelta === 1 ? 'exception_montant_chauffeur' : 'retablir_montant_general_chauffeur',
      'driver', d.id, { oldAmount: d.daily_target_amount, newAmount: targetAmount, targetException: exceptionDelta });
  }
  audit(req.user, 'modification_chauffeur', 'driver', d.id, { status, unitId });
  res.json({ ok: true });
});

// ---- REMPLACEMENT d'un chauffeur ----
// Définie avant POST /:id/:action pour éviter que `remplacement` soit capturé
// par le paramètre `:action`.
// Désactive un chauffeur (démission/licenciement/départ) et réattribue son
// matricule à un remplaçant. Historique (versements) conservé.
router.post('/:id/remplacement', requireRole('administrateur', 'direction'), (req, res) => {
  const db = getDb();
  const { motif, newDriverId, reuseMatricule, newMatricule } = req.body || {};
  if (!motif || !String(motif).trim()) {
    return res.status(400).json({ error: 'Le motif du remplacement est obligatoire.' });
  }
  const oldD = db.prepare('SELECT * FROM drivers WHERE id=? AND deleted_at IS NULL').get(req.params.id);
  if (!oldD) return res.status(404).json({ error: 'Chauffeur à remplacer introuvable.' });

  if (!reuseMatricule) {
    if (!newDriverId) return res.status(400).json({ error: 'Un chauffeur remplaçant doit être créé en premier.' });
    if (!newMatricule) return res.status(400).json({ error: 'Veuillez fournir un nouveau matricule pour le remplaçant.' });
  }

  try {
    const tx = db.transaction(() => {
      const oldMatricule = oldD.matricule;
      // 1. Désactiver l'ancien chauffeur (historique conservé).
      db.prepare(`UPDATE drivers SET deleted_at=datetime('now'), status='demissionne', updated_at=datetime('now') WHERE id=?`).run(oldD.id);
      db.prepare(`UPDATE vehicles SET current_driver_id=NULL, updated_at=datetime('now') WHERE current_driver_id=?`).run(oldD.id);
      // 1b. Changer le matricule de l'ancien chauffeur vers une valeur historique
      // (libère la valeur UNIQUE pour réutilisation par le remplaçant).
      db.prepare(`UPDATE drivers SET matricule=? WHERE id=?`).run(`${oldMatricule} (historique)`, oldD.id);
      // 2. Libérer l'ancien matricule dans le pool.
      libererIdentifiantParEntite(db, 'driver', oldD.id, req.user.username);
      // 3. Attribuer le matricule au remplaçant.
      const finalMatricule = reuseMatricule ? oldMatricule : newMatricule;
      attribuerIdentifiant(db, 'driver', newDriverId, `Chauffeur remplaçant ${finalMatricule}`, finalMatricule);
      db.prepare('UPDATE drivers SET matricule=? WHERE id=?').run(finalMatricule, newDriverId);
      // 4. Enregistrer le remplacement.
      const repInfo = db.prepare(
        `INSERT INTO replacement_records (type, old_entity_id, old_label, old_identifier, new_entity_id, new_label, new_identifier, reuse_identifier, motif, done_by)
         VALUES ('driver', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(oldD.id, `${oldD.last_name} ${oldD.first_name}`, oldMatricule, newDriverId, finalMatricule, finalMatricule, reuseMatricule ? 1 : 0, motif, req.user.username);
      audit(req.user, 'remplacement_chauffeur', 'driver', oldD.id, {
        old_matricule: oldMatricule,
        new_driver_id: newDriverId,
        new_matricule: finalMatricule,
        reuse: !!reuseMatricule,
        motif,
      });
      return { record_id: repInfo.lastInsertRowid, old_matricule: oldMatricule, new_matricule: finalMatricule };
    });
    const result = tx();
    res.status(200).json({ ok: true, ...result });
  } catch (e) {
    res.status(409).json({ error: 'Remplacement impossible : ' + e.message });
  }
});

// Désactivation / réactivation
router.post('/:id/:action', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  const action = req.params.action;
  if (!['desactiver', 'reactiver'].includes(action)) return res.status(400).json({ error: 'Action invalide' });
  const newStatus = action === 'desactiver' ? 'inactif' : 'actif';
  db.prepare(`UPDATE drivers SET status=?, updated_at=datetime('now') WHERE id=?`).run(newStatus, d.id);
  audit(req.user, action === 'desactiver' ? 'desactivation_chauffeur' : 'reactivation_chauffeur', 'driver', d.id);
  res.json({ ok: true, status: newStatus });
});

// Suppression logique du chauffeur (historique des versements conservé).
router.delete('/:id', requireRole('administrateur', 'direction', 'responsable_unite'), (req, res) => {
  const db = getDb();
  const d = db.prepare('SELECT * FROM drivers WHERE id=?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Chauffeur introuvable' });
  if (d.deleted_at) return res.status(409).json({ error: 'Chauffeur déjà supprimé' });
  if (!inScope(req.user, d)) return res.status(403).json({ error: 'Accès refusé — ce chauffeur n\'appartient pas à votre unité/caisse' });
  if (req.user.role_code === 'responsable_unite' && d.unit_id !== req.user.unit_id) {
    return res.status(403).json({ error: 'Vous ne pouvez gérer que votre propre unité' });
  }
  db.prepare(`UPDATE drivers SET deleted_at=datetime('now'), status='demissionne', updated_at=datetime('now') WHERE id=?`).run(d.id);
  // Détacher le véhicule courant (historique d'affectation conservé).
  db.prepare(`UPDATE vehicles SET current_driver_id=NULL, updated_at=datetime('now') WHERE current_driver_id=?`).run(d.id);
  // Libérer le matricule dans le pool (peut être réutilisé par un remplaçant).
  const oldMatricule = libererIdentifiantParEntite(db, 'driver', d.id, req.user.username);
  audit(req.user, 'suppression_chauffeur', 'driver', d.id, { matricule: d.matricule, matricule_libere: oldMatricule });
  res.json({ ok: true, status: 'supprime', matricule_libere: oldMatricule });
});

module.exports = router;
