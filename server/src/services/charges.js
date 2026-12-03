/**
 * NTL GESTION CAISSE — Service des charges sur versements.
 *
 * Une charge est attachée à un versement (payment_id). Plusieurs charges
 * possibles par versement. Catégories : carburant, peage, police, lavage,
 * reparation, autre.
 *
 * Formule : SOLDE NET = MONTANT BRUT DU VERSEMENT - TOTAL DES CHARGES.
 *
 * Droits d'accès par unité (appliqués côté serveur via scoping.js) :
 *  - responsable_unite / caissier : seules les charges de sa propre unité.
 *  - administrateur / direction / financier / pdg : toutes les charges.
 */
const { getDb } = require('../db/database');

const CATEGORIES = ['carburant', 'peage', 'police', 'lavage', 'reparation', 'autre'];

const CATEGORY_LABEL = {
  carburant: 'Carburant',
  peage: 'Péage',
  police: 'Police',
  lavage: 'Lavage',
  reparation: 'Réparation',
  autre: 'Autre',
};

function categoryLabel(c) { return CATEGORY_LABEL[c] || c; }

// Liste des charges avec filtres, isolement par unité.
function lister(db, opts = {}) {
  const database = db || getDb();
  const { unitId, vehicleId, driverId, category, from, to, paymentId, cashierId } = opts;
  const where = [];
  const args = [];
  if (unitId) { where.push('p.unit_id = ?'); args.push(unitId); }
  if (paymentId) { where.push('p.id = ?'); args.push(paymentId); }
  if (driverId) { where.push('d.id = ?'); args.push(driverId); }
  if (vehicleId) { where.push('p.vehicle_id = ?'); args.push(vehicleId); }
  if (category) { where.push('ch.category = ?'); args.push(category); }
  if (cashierId) { where.push('p.cashier_id = ?'); args.push(cashierId); }
  if (from) { where.push('p.payment_date >= ?'); args.push(from); }
  if (to) { where.push('p.payment_date <= ?'); args.push(to); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  return database.prepare(
    `SELECT ch.*, p.receipt_number, p.payment_date, p.payment_time, p.amount AS payment_amount,
            p.payment_method, p.unit_id, p.vehicle_id, p.driver_id,
            d.last_name AS driver_last_name, d.first_name AS driver_first_name, d.matricule AS driver_matricule,
            v.registration AS vehicle_registration, v.brand AS vehicle_brand, v.model AS vehicle_model,
            u.name AS unit_name,
            cu.full_name AS created_by_name
     FROM payment_charges ch
     JOIN payments p ON p.id = ch.payment_id
     JOIN drivers d ON d.id = p.driver_id
     LEFT JOIN vehicles v ON v.id = p.vehicle_id
     LEFT JOIN units u ON u.id = p.unit_id
     LEFT JOIN users cu ON cu.id = ch.created_by
     ${clause}
     ORDER BY p.payment_date DESC, p.payment_time DESC, ch.id DESC
     LIMIT 1000`
  ).all(...args);
}

// Charges d'un versement donné.
function parVersement(db, paymentId) {
  const database = db || getDb();
  return database.prepare(
    `SELECT ch.*, cu.full_name AS created_by_name FROM payment_charges ch
     LEFT JOIN users cu ON cu.id = ch.created_by
     WHERE ch.payment_id=? ORDER BY ch.id`
  ).all(paymentId);
}

// Ajout d'une charge sur un versement.
function ajouter(db, paymentId, category, amount, observation, by) {
  const database = db || getDb();
  if (!CATEGORIES.includes(category)) {
    throw Object.assign(new Error('Catégorie de charge invalide'), { code: 'BADCATEGORY' });
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt < 0) {
    throw Object.assign(new Error('Montant de charge invalide'), { code: 'BADAMOUNT' });
  }
  const info = database.prepare(
    `INSERT INTO payment_charges (payment_id, category, amount, observation, created_by)
     VALUES (?,?,?,?,?)`
  ).run(paymentId, category, amt, observation || null, by || null);
  return { id: Number(info.lastInsertRowid), payment_id: paymentId, category, amount: amt };
}

// Suppression d'une charge (uniquement avant validation définitive du versement).
function supprimer(db, chargeId, by) {
  const database = db || getDb();
  const ch = database.prepare('SELECT * FROM payment_charges WHERE id=?').get(chargeId);
  if (!ch) return null;
  // Vérifie que le versement n'est pas définitivement validé.
  const p = database.prepare('SELECT status FROM payments WHERE id=?').get(ch.payment_id);
  if (p && p.status === 'valide') {
    throw Object.assign(new Error('Impossible de supprimer une charge : le versement est déjà validé définitivement'), { code: 'LOCKED' });
  }
  database.prepare('DELETE FROM payment_charges WHERE id=?').run(chargeId);
  return ch;
}

// Total des charges d'un versement.
function totalVersement(db, paymentId) {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT COALESCE(SUM(amount),0) AS total, COUNT(*) AS n FROM payment_charges WHERE payment_id=?`
  ).get(paymentId);
  return { total: row.total, count: row.n };
}

// Agrégats (pour dashboard / exports) : totaux par catégorie, par unité, par période.
function agreges(db, opts = {}) {
  const database = db || getDb();
  const { unitId, from, to, driverId, vehicleId, cashierId } = opts;
  const where = [];
  const args = [];
  if (unitId) { where.push('p.unit_id = ?'); args.push(unitId); }
  if (cashierId) { where.push('p.cashier_id = ?'); args.push(cashierId); }
  if (driverId) { where.push('p.driver_id = ?'); args.push(driverId); }
  if (vehicleId) { where.push('p.vehicle_id = ?'); args.push(vehicleId); }
  if (from) { where.push('p.payment_date >= ?'); args.push(from); }
  if (to) { where.push('p.payment_date <= ?'); args.push(to); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const byCategory = database.prepare(
    `SELECT ch.category, COUNT(*) AS n, COALESCE(SUM(ch.amount),0) AS total
     FROM payment_charges ch JOIN payments p ON p.id=ch.payment_id
     ${clause} GROUP BY ch.category ORDER BY total DESC`
  ).all(...args);
  const byUnit = database.prepare(
    `SELECT u.name AS unit_name, COUNT(*) AS n, COALESCE(SUM(ch.amount),0) AS total
     FROM payment_charges ch JOIN payments p ON p.id=ch.payment_id
     LEFT JOIN units u ON u.id=p.unit_id
     ${clause} GROUP BY u.name ORDER BY total DESC`
  ).all(...args);
  const grandTotal = database.prepare(
    `SELECT COALESCE(SUM(ch.amount),0) AS total, COUNT(*) AS n
     FROM payment_charges ch JOIN payments p ON p.id=ch.payment_id ${clause}`
  ).get(...args);
  return { byCategory, byUnit, grandTotal };
}

module.exports = {
  CATEGORIES,
  CATEGORY_LABEL,
  categoryLabel,
  lister,
  parVersement,
  ajouter,
  supprimer,
  totalVersement,
  agreges,
};
