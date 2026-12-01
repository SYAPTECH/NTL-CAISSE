/**
 * NTL GESTION CAISSE — Gestion centralisée du montant de versement journalier.
 *
 * Un montant officiel (FCFA) est défini par la Direction / l'Administrateur.
 * Il s'applique automatiquement à tous les chauffeurs et véhicules actifs,
 * dans toutes les unités. Toute modification est synchronisée sur toutes les
 * interfaces et enregistrée dans l'historique.
 *
 * Les versements déjà enregistrés conservent le montant applicable au moment
 * de leur validation (ne jamais modifier rétroactivement).
 */
const { getDb } = require('../db/database');

// Mettre à jour uniquement les échéances présentes/futures sans versement
// enregistré ; ne jamais recalculer les historiques financiers existants.
function refreshUnpaidCollections(db) {
  const rows = db.prepare(`SELECT c.id,c.collection_date,c.driver_id,c.vehicle_id FROM daily_collections c
    WHERE c.collection_date >= date('now') AND c.status <> 'inactif'
      AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.driver_id=c.driver_id AND p.payment_date=c.collection_date)`).all();
  const resolve = require('./businessRules').resolveDailyTarget;
  const update = db.prepare('UPDATE daily_collections SET target_amount=? WHERE id=? AND target_amount<>?');
  let changed=0;
  for(const row of rows){const amount=resolve(db,row.driver_id,row.vehicle_id,row.collection_date).amount; changed+=update.run(amount,row.id,amount).changes;}
  return changed;
}

/**
 * Récupère le montant actif en vigueur.
 * @returns {{amount:number, effective_at:string, updated_by:string, updated_at:string}}
 */
function getMontantActif(db) {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT * FROM payment_amount_settings WHERE is_active=1 ORDER BY id DESC LIMIT 1`
  ).get();
  return row || null;
}

/**
 * Définit / modifie le montant officiel. Crée une nouvelle ligne active
 * (l'ancienne reste en historique, jamais écrasée rétroactivement).
 *
 * @param {number} amount nouveau montant (FCFA)
 * @param {string} [by] auteur
 * @param {string} [note] note facultative
 */
function setMontant(db, amount, by, note, expectedVersion, userId) {
  const database = db || getDb();
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw Object.assign(new Error('Montant invalide'), { code: 'BADMOUNT' });
  }
  const tx = database.transaction(() => {
    // Récupère l'ancien montant actif pour l'historique.
    const old = database.prepare(
      `SELECT id, amount FROM payment_amount_settings WHERE is_active=1 ORDER BY id DESC LIMIT 1`
    ).get();
    const currentVersion = old ? old.id : 0;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      throw Object.assign(new Error('Version du montant requise : actualisez la page avant de modifier.'), { code: 'VERSION_REQUIRED' });
    }
    if (expectedVersion !== currentVersion) {
      throw Object.assign(new Error('Le montant a été modifié sur un autre appareil. Actualisez avant de confirmer.'), { code: 'VERSION_CONFLICT', currentVersion });
    }
    const oldAmount = old ? old.amount : null;
    // Désactive l'ancienne ligne active (historique conservé).
    database.prepare(`UPDATE payment_amount_settings SET is_active=0 WHERE is_active=1`).run();
    // Nouvelle ligne active.
    database.prepare(
      `INSERT INTO payment_amount_settings (amount, currency, is_active, effective_at, updated_by, updated_at)
       VALUES (?, 'FCFA', 1, datetime('now'), ?, datetime('now'))`
    ).run(amt, by || null);
    // Historique du changement.
    database.prepare(
      `INSERT INTO payment_amount_history (old_amount, new_amount, changed_by, note) VALUES (?,?,?,?)`
    ).run(oldAmount, amt, by || null, note || null);
    // Synchronisation : le montant officiel est propagé à tous les
    // chauffeurs actifs et véhicules actifs, pour que l'échéance journalière
    // reflète immédiatement la nouvelle politique de versement.
    // Exception : les entités avec un montant exceptionnel (target_exception=1)
    // ne sont pas écrasées — une exception individuelle ne doit être
    // écrasée par une sync générale qu'avec autorisation explicite.
    database.prepare(`UPDATE drivers SET daily_target_amount=?, updated_at=datetime('now')
      WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`).run(amt);
    database.prepare(`UPDATE vehicles SET daily_target_amount=?, updated_at=datetime('now')
      WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`).run(amt);
    const collectionsUpdated = refreshUnpaidCollections(database);
    const version = database.prepare('SELECT id FROM payment_amount_settings WHERE is_active=1').get().id;
    database.prepare(`INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details)
      VALUES (?, ?, 'modification_montant_versement', 'setting', ?, ?)`)
      .run(userId || null, by || 'system', version, JSON.stringify({oldAmount, newAmount: amt, version, collectionsUpdated, note: note || null}));
    return { oldAmount, newAmount: amt, version, collectionsUpdated };
  });
  return tx.immediate();
}

/**
 * Historique complet des changements de montant.
 */
function historique(db) {
  const database = db || getDb();
  return database.prepare(
    `SELECT * FROM payment_amount_history ORDER BY changed_at DESC`
  ).all();
}

/**
 * Réapplique le montant officiel central (actif) à tous les chauffeurs et
 * véhicules actifs. Idempotente — utilisable par un planificateur externe
 * (cron / GitHub Actions) pour garantir que la synchronisation reste
 * cohérente même après des modifications directes en base ou des restarts.
 *
 * @param {object} [db] base
 * @param {string} [by] auteur du resync (ex: 'cron')
 * @returns {{amount:number, driversUpdated:number, vehiclesUpdated:number}}
 */
function resynchroniser(db, by) {
  const database = db || getDb();
  const tx = database.transaction(() => {
    const actif = getMontantActif(database);
    if (!actif) return { amount: 0, driversUpdated: 0, vehiclesUpdated: 0, version: 0 };
    const amount = actif.amount;
    const d = database.prepare(
      `UPDATE drivers SET daily_target_amount=?, updated_at=datetime('now')
       WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`
    ).run(amount);
    const v = database.prepare(
      `UPDATE vehicles SET daily_target_amount=?, updated_at=datetime('now')
       WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`
    ).run(amount);
    const collectionsUpdated = refreshUnpaidCollections(database);
    // Journal d'audit du resync.
    database.prepare(
      `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details)
       VALUES (NULL, ?, 'resync_montant_versement', 'setting', NULL, ?)`
    ).run(by || 'system', JSON.stringify({ amount, driversUpdated: d.changes, vehiclesUpdated: v.changes, collectionsUpdated }));
    return { amount, version: actif.id, driversUpdated: d.changes, vehiclesUpdated: v.changes, collectionsUpdated };
  });
  return tx.immediate();
}

module.exports = { getMontantActif, setMontant, historique, resynchroniser };
