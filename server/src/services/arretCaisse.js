/**
 * NTL GESTION CAISSE — Service de l'arrêté de caisse journalier.
 *
 * Agrège toutes les données nécessaires à l'arrêté de caisse d'une session :
 *  - montant compté (cash_closures.counted_cash)
 *  - totaux par méthode de versement
 *  - total des charges
 *  - solde net = brut - charges
 *  - écart théorique/réel
 *  - identité + horodatage
 */
const { getDb } = require('../db/database');

const METHODE_LABELS = {
  especes: 'Espèces',
  wave: 'Wave',
  orange_money: 'Orange Money',
  autre_mobile: 'Autre Mobile Money',
};

// Récupère toutes les données d'une session pour l'arrêté.
function preparer(db, sessionId) {
  const database = db || getDb();
  const s = database.prepare(
    `SELECT s.*, cr.cashier_id, u.full_name AS cashier_name,
            cl.expected_cash, cl.counted_cash, cl.electronic_total, cl.total_declared,
            cl.difference, cl.closure_status, cl.closed_at, cl.note AS closure_note
     FROM cash_sessions s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN users u ON u.id = cr.cashier_id
     LEFT JOIN cash_closures cl ON cl.cash_session_id = s.id
     WHERE s.id=?`
  ).get(sessionId);
  if (!s) return null;

  // Totaux par méthode de versement.
  const byMethod = database.prepare(
    `SELECT p.payment_method AS method, SUM(m.amount) AS amount
     FROM cash_movements m
     JOIN payments p ON p.id = m.payment_id
     WHERE m.cash_session_id=? AND m.type='encaissement'
     GROUP BY p.payment_method`
  ).all(sessionId);

  // Total des charges pour les versements de la session.
  const chargeRow = database.prepare(
    `SELECT COALESCE(SUM(ch.amount),0) AS total
     FROM payment_charges ch
     JOIN payments p ON p.id = ch.payment_id
     WHERE p.cash_session_id=?`
  ).get(sessionId);

  const totalCharges = chargeRow ? chargeRow.total : 0;
  const totalDeclared = s.total_declared || 0;
  const netBalance = Math.round((totalDeclared - totalCharges) * 100) / 100;

  // Historique des réouvertures de la session.
  const reopenings = database.prepare(
    `SELECT * FROM cash_reopenings WHERE cash_session_id=? ORDER BY id`
  ).all(sessionId);

  return {
    session_date: s.session_date,
    cashier_name: s.cashier_name,
    cashier_id: s.cashier_id,
    opened_at: s.opened_at,
    closed_at: s.closed_at,
    expected_cash: s.expected_cash || 0,
    counted_cash: s.counted_cash || 0,
    difference: s.difference || 0,
    total_declared: totalDeclared,
    total_charges: totalCharges,
    net_balance: netBalance,
    closure_status: s.closure_status || 'ouverte',
    byMethod,
    reopenings,
  };
}

module.exports = { preparer, METHODE_LABELS };
