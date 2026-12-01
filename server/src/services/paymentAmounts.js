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

/**
 * Récupère le montant actif en vigueur.
 * @returns {{amount:number, effective_at:string, updated_by:string, updated_at:string}}
 */
function getMontantActif(db) {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT * FROM payment_amount_settings WHERE is_active=1 ORDER BY effective_at DESC LIMIT 1`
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
function setMontant(db, amount, by, note) {
  const database = db || getDb();
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw Object.assign(new Error('Montant invalide'), { code: 'BADMOUNT' });
  }
  const tx = database.transaction(() => {
    // Récupère l'ancien montant actif pour l'historique.
    const old = database.prepare(
      `SELECT amount FROM payment_amount_settings WHERE is_active=1 ORDER BY effective_at DESC LIMIT 1`
    ).get();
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
    return { oldAmount, newAmount: amt };
  });
  return tx();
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
  const actif = getMontantActif(database);
  if (!actif) return { amount: 0, driversUpdated: 0, vehiclesUpdated: 0 };
  const amount = actif.amount;
  const tx = database.transaction(() => {
    const d = database.prepare(
      `UPDATE drivers SET daily_target_amount=?, updated_at=datetime('now')
       WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`
    ).run(amount);
    const v = database.prepare(
      `UPDATE vehicles SET daily_target_amount=?, updated_at=datetime('now')
       WHERE deleted_at IS NULL AND (target_exception IS NULL OR target_exception=0)`
    ).run(amount);
    // Journal d'audit du resync.
    database.prepare(
      `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details)
       VALUES (NULL, ?, 'resync_montant_versement', 'setting', NULL, ?)`
    ).run(by || 'system', JSON.stringify({ amount, driversUpdated: d.changes, vehiclesUpdated: v.changes }));
    return { amount, driversUpdated: d.changes, vehiclesUpdated: v.changes };
  });
  return tx();
}

module.exports = { getMontantActif, setMontant, historique, resynchroniser };
