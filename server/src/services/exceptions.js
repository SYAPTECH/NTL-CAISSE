/**
 * NTL GESTION CAISSE — Service des autorisations de versement exceptionnel.
 *
 * Un versement exceptionnel permet à un caissier d'une autre unité d'encaisser
 * pour un chauffeur/véhicule d'une unité différente. Conditions :
 *  - Autorisation du responsable de l'unité d'origine.
 *  - Motif obligatoire.
 *  - Traçabilité complète (qui a autorisé, qui a encaissé, quand).
 *  - Le versement reste rattaché à l'unité d'origine du chauffeur/véhicule.
 *  - Protection anti-doubles encaissements : une autorisation ne peut être
 *    utilisée qu'une fois.
 */
const { getDb } = require('../db/database');

function lister(db, opts = {}) {
  const database = db || getDb();
  const { unitId, driverId, status, replacementCashierId } = opts;
  const where = [];
  const args = [];
  if (replacementCashierId) { where.push('a.replacement_cashier_id = ?'); args.push(replacementCashierId); }
  else if (unitId) { where.push('a.origin_unit_id = ?'); args.push(unitId); }
  if (driverId) { where.push('a.driver_id = ?'); args.push(driverId); }
  if (status) { where.push('a.status = ?'); args.push(status); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  return database.prepare(
    `SELECT a.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule AS driver_matricule,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model,
            ou.name AS origin_unit_name, ru.name AS replacement_unit_name,
            oc.full_name AS origin_cashier_name, rc.full_name AS replacement_cashier_name,
            au.full_name AS authorized_by_name
     FROM payment_exception_authorizations a
     JOIN drivers d ON d.id = a.driver_id
     LEFT JOIN vehicles v ON v.id = a.vehicle_id
     JOIN units ou ON ou.id = a.origin_unit_id
     LEFT JOIN units ru ON ru.id = a.replacement_unit_id
     LEFT JOIN users oc ON oc.id = a.origin_cashier_id
     JOIN users rc ON rc.id = a.replacement_cashier_id
     LEFT JOIN users au ON au.id = a.authorized_by
     ${clause}
     ORDER BY a.authorized_at DESC LIMIT 300`
  ).all(...args);
}

function getParId(db, id) {
  const database = db || getDb();
  return database.prepare(
    `SELECT a.*, d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule AS driver_matricule,
            v.registration AS vehicle_registration,
            ou.name AS origin_unit_name, ru.name AS replacement_unit_name,
            oc.full_name AS origin_cashier_name, rc.full_name AS replacement_cashier_name,
            au.full_name AS authorized_by_name
     FROM payment_exception_authorizations a
     JOIN drivers d ON d.id = a.driver_id
     LEFT JOIN vehicles v ON v.id = a.vehicle_id
     JOIN units ou ON ou.id = a.origin_unit_id
     LEFT JOIN units ru ON ru.id = a.replacement_unit_id
     LEFT JOIN users oc ON oc.id = a.origin_cashier_id
     JOIN users rc ON rc.id = a.replacement_cashier_id
     LEFT JOIN users au ON au.id = a.authorized_by
     WHERE a.id=?`
  ).get(id);
}

function creer(db, { driverId, vehicleId, originUnitId, replacementCashierId, reason, authorizedBy }) {
  const database = db || getDb();
  const driver = database.prepare('SELECT * FROM drivers WHERE id=?').get(driverId);
  if (!driver) throw Object.assign(new Error('Chauffeur introuvable'), { code: 'NODRIVER' });
  if (!reason || !reason.trim()) throw Object.assign(new Error('Le motif est obligatoire'), { code: 'NOREASON' });
  const replCashier = database.prepare('SELECT * FROM users WHERE id=?').get(replacementCashierId);
  if (!replCashier) throw Object.assign(new Error('Caissier de remplacement introuvable'), { code: 'NOCASHIER' });
  const info = database.prepare(
    `INSERT INTO payment_exception_authorizations
       (driver_id, vehicle_id, origin_unit_id, origin_cashier_id, replacement_cashier_id, replacement_unit_id, authorized_by, reason)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(driverId, vehicleId || null, originUnitId, driver.cashier_id || null,
    replacementCashierId, replCashier.unit_id || null, authorizedBy, reason);
  return { id: Number(info.lastInsertRowid) };
}

function utiliser(db, id, paymentId, by) {
  const database = db || getDb();
  return database.transaction(()=>{
    const a = database.prepare('SELECT * FROM payment_exception_authorizations WHERE id=?').get(id);
    if (!a) throw Object.assign(new Error('Autorisation introuvable'), { code: 'NOAUTH' });
    if (a.status !== 'active') throw Object.assign(new Error('Autorisation déjà utilisée ou annulée'), { code: 'USED' });
    const payment=database.prepare('SELECT driver_id,vehicle_id,cashier_id,unit_id FROM payments WHERE id=?').get(paymentId);
    if(!payment || payment.driver_id!==a.driver_id || payment.cashier_id!==a.replacement_cashier_id ||
       payment.unit_id!==a.origin_unit_id || (a.vehicle_id!=null && payment.vehicle_id!==a.vehicle_id)) {
      throw Object.assign(new Error('Versement incompatible avec cette autorisation'),{code:'PAYMENT_MISMATCH'});
    }
    const updated=database.prepare(
      `UPDATE payment_exception_authorizations SET status='utilisee', used_payment_id=?, used_at=datetime('now') WHERE id=? AND status='active'`
    ).run(paymentId, id);
    if(!updated.changes)throw Object.assign(new Error('Autorisation déjà utilisée ou annulée'),{code:'USED'});
    return a;
  }).immediate();
}

function annuler(db, id, by) {
  const database = db || getDb();
  const a = database.prepare('SELECT * FROM payment_exception_authorizations WHERE id=?').get(id);
  if (!a) throw Object.assign(new Error('Autorisation introuvable'), { code: 'NOAUTH' });
  if (a.status !== 'active') throw Object.assign(new Error('Impossible d\'annuler une autorisation déjà utilisée'), { code: 'USED' });
  database.prepare(`UPDATE payment_exception_authorizations SET status='annulee' WHERE id=?`).run(id);
  return a;
}

module.exports = { lister, getParId, creer, utiliser, annuler };
