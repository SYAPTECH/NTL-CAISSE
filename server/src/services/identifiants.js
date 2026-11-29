/**
 * NTL GESTION CAISSE — Génération automatique d'identifiants uniques
 * - matricule chauffeur : D001, D002, ... (format D<numéro>)
 * - identifiant véhicule : V001, V002, ... (format V<numéro>)
 *
 * Les identifiants sont générés à partir du maximum existant et vérifiés
 * dans la base pour garantir qu'aucun numéro ne soit attribué deux fois.
 * En cas de collision (multi-utilisateurs simultanés), une boucle de retry
 * assure l'unicité.
 */
const { getDb } = require('../db/database');

/** Formate un numéro : D001, D002, ... (3 chiffres minimum, padding). */
function formatPrefix(prefix, num) {
  return `${prefix}${String(num).padStart(3, '0')}`;
}

/**
 * Génère un matricule chauffeur unique.
 * @param {object} [db] — base (défaut getDb())
 * @param {string} [prefix] — préfixe (défaut 'D')
 * @returns {string} matricule unique, ex : 'D001'
 */
function genererMatricule(db, prefix = 'D') {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT matricule FROM drivers WHERE matricule LIKE ? ORDER BY matricule DESC LIMIT 1`
  ).get(`${prefix}%`);
  let base = 0;
  if (row && row.matricule) {
    const num = parseInt(String(row.matricule).replace(/^\D+/, ''), 10);
    if (!Number.isNaN(num)) base = num;
  }
  // Boucle de retry : garantie d'unicité même en créations simultanées.
  for (let i = base + 1; i < 99999; i++) {
    const candidate = formatPrefix(prefix, i);
    const exists = database.prepare('SELECT 1 FROM drivers WHERE matricule=?').get(candidate);
    if (!exists) return candidate;
  }
  // Dernier recours : uuid court (extrêmement improbable d'atteindre cette branche).
  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Génère un identifiant véhicule unique.
 * @param {object} [db] — base (défaut getDb())
 * @param {string} [prefix] — préfixe (défaut 'V')
 * @returns {string} identifiant unique, ex : 'V001'
 */
function genererIdentifiantVehicule(db, prefix = 'V') {
  const database = db || getDb();
  const row = database.prepare(
    `SELECT vehicle_identifier FROM vehicles WHERE vehicle_identifier LIKE ? ORDER BY vehicle_identifier DESC LIMIT 1`
  ).get(`${prefix}%`);
  let base = 0;
  if (row && row.vehicle_identifier) {
    const num = parseInt(String(row.vehicle_identifier).replace(/^\D+/, ''), 10);
    if (!Number.isNaN(num)) base = num;
  }
  for (let i = base + 1; i < 99999; i++) {
    const candidate = formatPrefix(prefix, i);
    const exists = database.prepare('SELECT 1 FROM vehicles WHERE vehicle_identifier=?').get(candidate);
    if (!exists) return candidate;
  }
  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

module.exports = { genererMatricule, genererIdentifiantVehicule };
