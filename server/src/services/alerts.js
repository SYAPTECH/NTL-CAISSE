const { getDb } = require('../db/database');

// 8 alertes prévues par le cahier des charges. Chaque alerte :
// type, date/heure, description, entité concernée, priorité, statut, responsable.
const ALERT_TYPES = [
  'retard_versement',
  'caisse_non_cloturee',
  'ecart_caisse',
  'versement_attente_validation',
  'demande_repos',
  'changement_affectation',
  'rapport_journalier',
  'paiement_electronique_verification',
  'versement_rejete',
  'autorisation_versement_exceptionnel',
];

function createAlert(db, {
  type, title, message, entityType = null, entityId = null, unitId = null,
  priority = 'normal', assignedTo = null,
}) {
  if (!ALERT_TYPES.includes(type)) throw new Error(`Type d'alerte inconnu : ${type}`);
  const info = db.prepare(
    `INSERT INTO notifications (type, title, message, entity_type, entity_id, unit_id, priority, assigned_to)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(type, title, message, entityType, entityId, unitId, priority, assignedTo);
  return info.lastInsertRowid;
}

// Alerte 4 : versement enregistré, en attente de la validation financière.
function alertPendingValidation(db, payment, assignedTo) {
  createAlert(db, {
    type: 'versement_attente_validation',
    title: 'Versement en attente de validation financière',
    message: `Le versement ${payment.receipt_number} de ${payment.amount} FCFA (chauffeur : ${payment.driver_name || payment.driver_id}) attend la validation du responsable financier.`,
    entityType: 'payment', entityId: payment.id, unitId: payment.unit_id,
    priority: 'eleve', assignedTo,
  });
}

// Alerte 8 : paiement électronique à vérifier.
function alertElectronicVerification(db, payment, assignedTo) {
  createAlert(db, {
    type: 'paiement_electronique_verification',
    title: 'Paiement électronique à vérifier',
    message: `Le versement ${payment.receipt_number} (${payment.payment_method}) de ${payment.amount} FCFA doit être vérifié : aucune vérification automatique n'a été effectuée.`,
    entityType: 'payment', entityId: payment.id, unitId: payment.unit_id,
    priority: 'eleve', assignedTo,
  });
}

// Alerte de rejet : le caissier est informé immédiatement qu'un versement a été
// rejeté par le responsable financier / administrateur, avec le motif.
function alertRejet(db, payment, reason, assignedTo) {
  createAlert(db, {
    type: 'versement_rejete',
    title: 'Versement rejeté',
    message: `Le versement ${payment.receipt_number} de ${payment.amount} FCFA a été rejeté : ${reason}. Le caissier peut corriger et soumettre à nouveau le versement.`,
    entityType: 'payment', entityId: payment.id, unitId: payment.unit_id,
    priority: 'eleve', assignedTo,
  });
}

// Notification d'autorisation de versement exceptionnel : le caissier de
// remplacement est informé qu'un chauffeur d'une autre unité est autorisé à
// encaisser auprès de lui.
function alertExceptionRemplacement(db, authorization) {
  createAlert(db, {
    type: 'autorisation_versement_exceptionnel',
    title: 'Autorisation de versement exceptionnel',
    message: `Le chauffeur ${authorization.driver_last_name || authorization.driver_id} (unité ${authorization.origin_unit_id}) est autorisé à effectuer son versement auprès de vous. Motif : ${authorization.reason}.`,
    entityType: 'payment_exception_authorization', entityId: authorization.id,
    unitId: authorization.replacement_unit_id,
    priority: 'eleve', assignedTo: authorization.replacement_cashier_id,
  });
}

// Alerte 5 : demande de repos.
function alertRestRequest(db, request) {
  createAlert(db, {
    type: 'demande_repos',
    title: 'Demande de repos à traiter',
    message: `Demande de repos pour le ${request.rest_date} (${request.driver_name || request.driver_id}).`,
    entityType: 'rest_request', entityId: request.id, unitId: request.unit_id,
    priority: 'normal', assignedTo: request.responsable_unit_id,
  });
}

// Alerte 6 : changement d'affectation.
function alertAssignmentChange(db, assignment) {
  createAlert(db, {
    type: 'changement_affectation',
    title: 'Changement d\'affectation d\'un véhicule',
    message: `Le véhicule ${assignment.vehicle_identifier || assignment.vehicle_id} a été affecté au chauffeur ${assignment.driver_name || assignment.driver_id}.`,
    entityType: 'vehicle_assignment', entityId: assignment.id, unitId: assignment.unit_id,
    priority: 'normal', assignedTo: assignment.responsable_unit_id,
  });
}

// Alerte 1 : retard ou absence de versement d'un chauffeur (échéance non honorée).
function alertRetard(db, collection, assignedTo) {
  createAlert(db, {
    type: 'retard_versement',
    title: 'Retard ou absence de versement',
    message: `Le chauffeur n'a pas honoré son objectif de ${collection.target_amount} FCFA pour le ${collection.collection_date}.`,
    entityType: 'daily_collection', entityId: collection.id, unitId: collection.unit_id,
    priority: 'eleve', assignedTo,
  });
}

// Alerte 3 : écart entre espèces théoriques et espèces comptées.
function alertCashVariance(db, closure) {
  createAlert(db, {
    type: 'ecart_caisse',
    title: 'Écart détecté en caisse',
    message: `Écart de ${closure.difference} FCFA entre les espèces théoriques (${closure.expected_cash}) et les espèces comptées (${closure.counted_cash}) pour la caisse clôturée du ${closure.session_date}.`,
    entityType: 'cash_closure', entityId: closure.id, priority: 'critique',
    assignedTo: closure.assigned_to,
  });
}

// Job de supervision : caisses non clôturées (alerte 2) + retards (alerte 1).
function runSupervisionJob(db) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  let alertsCreated = 0;

  // Alerte 2 : caisse ouverte non clôturée en fin de journée.
  const openSessions = db.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     WHERE s.status='ouverte' AND s.session_date < ?`
  ).all(today);
  for (const s of openSessions) {
    const exists = db.prepare(
      `SELECT 1 FROM notifications WHERE type='caisse_non_cloturee' AND entity_type='cash_session' AND entity_id=?`
    ).get(s.id);
    if (!exists) {
      createAlert(db, {
        type: 'caisse_non_cloturee',
        title: 'Caisse non clôturée en fin de journée',
        message: `La caisse de ${s.cashier_name} (session du ${s.session_date}) est encore ouverte.`,
        entityType: 'cash_session', entityId: s.id, priority: 'eleve',
        assignedTo: s.cashier_id,
      });
      alertsCreated++;
    }
  }

  // Alerte 1 : échéances en retard pour les jours écoulés.
  const late = db.prepare(
    `SELECT c.*, d.last_name, d.first_name, u.id AS responsable_unit_id
     FROM daily_collections c
     JOIN drivers d ON d.id = c.driver_id
     LEFT JOIN users u ON u.unit_id = c.unit_id AND u.is_active = 1
     AND EXISTS (SELECT 1 FROM roles r WHERE r.id = u.role_id AND r.code = 'responsable_unite')
     WHERE c.collection_date < ? AND c.status IN ('attendu','retard')
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.type='retard_versement' AND n.entity_type='daily_collection' AND n.entity_id=c.id
       )`
  ).all(today);
  for (const c of late) {
    alertRetard(db, c, c.responsable_unit_id);
    alertsCreated++;
  }
  return alertsCreated;
}

module.exports = {
  ALERT_TYPES, createAlert, alertPendingValidation, alertElectronicVerification,
  alertRestRequest, alertAssignmentChange, alertRetard, alertCashVariance, alertRejet, alertExceptionRemplacement, runSupervisionJob,
};
// rebuild trigger 1796089239
