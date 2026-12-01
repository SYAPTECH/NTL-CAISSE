const { getDb } = require('../db/database');

// Journal d'audit centralisé — aucune suppression possible (contraintes métier).
function audit(user, action, entityType = null, entityId = null, details = null) {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details)
     VALUES (?,?,?,?,?,?)`
  ).run(
    user ? user.id : null,
    user ? user.username : 'system',
    action,
    entityType,
    entityId,
    details ? JSON.stringify(details) : null
  );
}

// Numéro de reçu unique : NTL-<JJMMAAAA>-<NNNN>, monotone, anti-doublon.
function nextReceiptNumber(db, dateStr) {
  const prefix = `NTL-${dateStr.replace(/-/g, '')}-`;
  const row = db.prepare(
    `SELECT receipt_number FROM receipts WHERE receipt_number LIKE ?
     UNION SELECT receipt_number FROM payments WHERE receipt_number LIKE ?
     ORDER BY receipt_number DESC LIMIT 1`
  ).get(`${prefix}%`, `${prefix}%`);
  let n = 1;
  if (row && row.receipt_number) {
    n = parseInt(row.receipt_number.slice(prefix.length), 10) + 1;
  }
  return `${prefix}${String(n).padStart(4, '0')}`;
}

// Règle de priorité explicite des objectifs :
// 1) montant configuré pour le CHAUFFEUR (table daily_targets)
// 2) montant sur la fiche du CHAUFFEUR (drivers.daily_target_amount)
// 3) montant configuré pour le VÉHICULE (table daily_targets)
// 4) montant sur la fiche du VÉHICULE (vehicles.daily_target_amount)
// 5) montant global (paramètres)
// Le montant en vigueur est celui dont la date d'entrée en vigueur est <= date
// (et fin_date >= date si définie). Les anciennes configurations ne sont jamais
// écrasées rétroactivement (historique conservé dans daily_targets).
function resolveDailyTarget(db, driverId, vehicleId, dateStr) {
  const driverTarget = db.prepare(
    `SELECT amount FROM daily_targets
     WHERE scope_type='driver' AND scope_id=? AND is_active=1
       AND effective_date <= ? AND (end_date IS NULL OR end_date >= ?)
     ORDER BY effective_date DESC LIMIT 1`
  ).get(driverId, dateStr, dateStr);
  if (driverTarget) return { amount: driverTarget.amount, source: 'driver' };

  const driverRow = db.prepare(`SELECT daily_target_amount FROM drivers WHERE id=?`).get(driverId);
  if (driverRow && driverRow.daily_target_amount > 0) {
    return { amount: driverRow.daily_target_amount, source: 'driver' };
  }

  if (vehicleId) {
    const vehicleTarget = db.prepare(
      `SELECT amount FROM daily_targets
       WHERE scope_type='vehicle' AND scope_id=? AND is_active=1
         AND effective_date <= ? AND (end_date IS NULL OR end_date >= ?)
       ORDER BY effective_date DESC LIMIT 1`
    ).get(vehicleId, dateStr, dateStr);
    if (vehicleTarget) return { amount: vehicleTarget.amount, source: 'vehicle' };

    const vehicleRow = db.prepare(`SELECT daily_target_amount FROM vehicles WHERE id=?`).get(vehicleId);
    if (vehicleRow && vehicleRow.daily_target_amount > 0) {
      return { amount: vehicleRow.daily_target_amount, source: 'vehicle' };
    }
  }

  // En dernier recours : montant global centralisé défini par l'administrateur
  // (payment_amount_settings) — sinon ancienne option settings.global_daily_target.
  const central = db.prepare(
    `SELECT amount FROM payment_amount_settings WHERE is_active=1 ORDER BY effective_at DESC LIMIT 1`
  ).get();
  let amount = central ? central.amount : 0;
  if (!amount) {
    const global = db.prepare(
      `SELECT value FROM settings WHERE key='global_daily_target'`
    ).get();
    amount = global ? parseFloat(global.value) : 0;
  }
  return { amount, source: 'global' };
}

// Génère les échéances journalières : une ligne par chauffeur actif pour la date.
// Un chauffeur en repos approuvé est 'inactif' (pas d'objectif, pas d'alerte de retard).
// Le montant réel attribué suit l'affectation réelle du jour (remplacements inclus).
function generateDailyCollections(db, dateStr) {
  const drivers = db.prepare(
    `SELECT id, unit_id, vehicle_id FROM drivers WHERE status='actif'`
  ).all();

  // Affectations en cours au moment de la date (remplacements pris en compte).
  const assignments = db.prepare(
    `SELECT va.vehicle_id, va.driver_id, va.start_at, va.end_at
     FROM vehicle_assignments va
     WHERE va.start_at <= ? AND (va.end_at IS NULL OR va.end_at > ?)`
  ).all(dateStr + ' 23:59:59', dateStr + ' 00:00:00');
  const driverVehicles = {};
  for (const a of assignments) {
    if (!driverVehicles[a.driver_id]) driverVehicles[a.driver_id] = [];
    driverVehicles[a.driver_id].push(a.vehicle_id);
  }

  const restDays = new Set(
    db.prepare(`SELECT driver_id FROM driver_rest_days WHERE rest_date=? AND status='approuve'`)
      .all(dateStr).map((r) => r.driver_id)
  );

  const ins = db.prepare(
    `INSERT INTO daily_collections (collection_date, driver_id, vehicle_id, unit_id, target_amount, status)
     VALUES (?,?,?,?,?,?)
     ON CONFLICT(collection_date, driver_id) DO UPDATE SET
       vehicle_id=excluded.vehicle_id, unit_id=excluded.unit_id,
       target_amount=CASE
         WHEN daily_collections.collection_date >= date('now')
          AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.driver_id=daily_collections.driver_id
                          AND p.payment_date=daily_collections.collection_date)
         THEN excluded.target_amount ELSE daily_collections.target_amount END,
       status=excluded.status`
  );

  const result = [];
  for (const d of drivers) {
    if (restDays.has(d.id)) {
      ins.run(dateStr, d.id, null, d.unit_id, 0, 'inactif');
      result.push({ driverId: d.id, status: 'inactif', target: 0 });
      continue;
    }
    // Véhicule effectivement utilisé ce jour (remplacement possible).
    const vehicles = driverVehicles[d.id] || (d.vehicle_id ? [d.vehicle_id] : []);
    const vehicleId = vehicles[0] || null;
    const { amount, source } = resolveDailyTarget(db, d.id, vehicleId, dateStr);
    ins.run(dateStr, d.id, vehicleId, d.unit_id, amount, 'attendu');
    result.push({ driverId: d.id, vehicleId, status: 'attendu', target: amount, source });
  }
  // Mise à jour des montants collectés réels à partir des versements enregistrés.
  refreshCollectionStatus(db, dateStr);
  return result;
}

// Recalcule le statut d'échéance à partir des versements réellement enregistrés.
function refreshCollectionStatus(db, dateStr) {
  const rows = db.prepare(
    `SELECT c.id, c.target_amount,
       COALESCE(SUM(CASE WHEN p.status IN ('valide','en_attente_validation','valide_caissier','enregistre','hors_ligne')
                      THEN p.amount ELSE 0 END), 0) AS collected
     FROM daily_collections c
     LEFT JOIN payments p ON p.driver_id = c.driver_id AND p.payment_date = c.collection_date
     WHERE c.collection_date = ?
     GROUP BY c.id`
  ).all(dateStr);
  const upd = db.prepare(`UPDATE daily_collections SET collected_amount=?, status=? WHERE id=? AND status != 'inactif'`);
  for (const r of rows) {
    let status = r.target_amount <= 0 ? 'attendu' : 'attendu';
    if (r.target_amount > 0) {
      if (r.collected > r.target_amount) status = 'excedent';
      else if (r.collected >= r.target_amount) status = 'encaisse';
      else if (r.collected > 0) status = 'partiel';
    }
    upd.run(r.collected, status, r.id);
  }
}

module.exports = { audit, nextReceiptNumber, resolveDailyTarget, generateDailyCollections, refreshCollectionStatus };
