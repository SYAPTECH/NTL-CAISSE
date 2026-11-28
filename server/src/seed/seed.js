// Seed NTL CAISSE — données de démonstration (SYAPTECH).
// Utilisation : DB_FILE=./data/ntl-caisse.demo.db node server/src/seed/seed.js
// Les données de démonstration sont stockées dans un fichier séparé des données réelles.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { getDb, runMigrations } = require('../db/database');
const { nextReceiptNumber, generateDailyCollections } = require('../services/businessRules');
const { alertPendingValidation } = require('../services/alerts');

runMigrations();
const db = getDb();
const isDemo = /demo/i.test(process.env.DB_FILE || '');

// ---------------------------------------------------------------- rôles
const roles = [
  ['administrateur', 'Administrateur de l\'application'],
  ['direction', 'Direction NTL'],
  ['financier', 'Responsable financier / Comptabilité'],
  ['caissier', 'Caissier'],
  ['responsable_unite', 'Responsable d\'unité'],
];
const roleIds = {};
for (const [code, name] of roles) {
  db.prepare('INSERT INTO roles (code, name) VALUES (?,?) ON CONFLICT(code) DO NOTHING').run(code, name);
  roleIds[code] = db.prepare('SELECT id FROM roles WHERE code=?').get(code).id;
}

// Permissions granulaires (exemples)
const permissions = [
  ['gestion_utilisateurs', 'Gestion des utilisateurs'],
  ['gestion_unites', 'Gestion des unités'],
  ['gestion_caisses', 'Gestion des caisses'],
  ['validation_financiere', 'Validation financière (2ème validation)'],
  ['consultation_tous', 'Consultation de toutes les opérations'],
  ['supervision_technique', 'Sauvegardes et supervision technique'],
];
for (const [code, name] of permissions) {
  db.prepare('INSERT INTO permissions (code, name) VALUES (?,?) ON CONFLICT(code) DO NOTHING').run(code, name);
}
const grant = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?,?)');
for (const [code] of permissions) {
  grant.run(roleIds.administrateur, db.prepare('SELECT id FROM permissions WHERE code=?').get(code).id);
}
for (const code of ['consultation_tous', 'validation_financiere']) {
  grant.run(roleIds.financier, db.prepare('SELECT id FROM permissions WHERE code=?').get(code).id);
}

// ---------------------------------------------------------------- unités
db.prepare('INSERT INTO units (code, name, description) VALUES (?,?,?) ON CONFLICT(code) DO NOTHING')
  .run('UN1', 'Unité Dakar Centre', 'Unité de transport urbain — Dakar centre');
db.prepare('INSERT INTO units (code, name, description) VALUES (?,?,?) ON CONFLICT(code) DO NOTHING')
  .run('UN2', 'Unité Thiès', 'Unité de transport interurbain — Thiès');
const unitIds = db.prepare('SELECT id, code FROM units ORDER BY id').all().reduce((m, u) => (m[u.code] = u.id, m), {});

// ---------------------------------------------------------------- utilisateurs
const users = [
  ['admin', 'Administrateur NTL', 'administrateur', null, 'Admin@ntl!2026'],
  ['direction', 'Directeur NTL', 'direction', null, 'Direction@ntl!2026'],
  ['financier', 'Comptable NTL', 'financier', null, 'Financier@ntl!2026'],
  ['caissier1', 'Marie Ndao', 'caissier', 'UN1', 'Caisse@ntl!2026'],
  ['caissier2', 'Ibrahima Sow', 'caissier', 'UN2', 'Caisse@ntl!2026'],
  ['resp1', 'Ousmane Ndiaye', 'responsable_unite', 'UN1', 'Resp@ntl!2026'],
  ['resp2', 'Aminato Tall', 'responsable_unite', 'UN2', 'Resp@ntl!2026'],
];
const userIds = {};
for (const [username, fullName, role, unit, pwd] of users) {
  db.prepare(
    `INSERT INTO users (username, password_hash, full_name, role_id, unit_id, must_change_password)
     VALUES (?,?,?,?,?,0) ON CONFLICT(username) DO NOTHING`
  ).run(username, bcrypt.hashSync(pwd, 10), fullName, roleIds[role], unit ? unitIds[unit] : null);
  userIds[username] = db.prepare('SELECT id FROM users WHERE username=?').get(username).id;
}

// ---------------------------------------------------------------- chauffeurs
const drivers = [
  ['D001', 'Ndiaye', 'El Hadji', '771111001', 'UN1', 'V001'],
  ['D002', 'Sow', 'Ibrahima', '771111002', 'UN1', 'V002'],
  ['D003', 'Ndoye', 'Marie', '771111003', 'UN2', 'V003'],
  ['D004', 'Tall', 'Ousmane', '771111004', 'UN2', null],
  ['D005', 'Diallo', 'Abdou', '771111005', 'UN1', 'V004'],
];
const driverIds = {};
for (const [mat, ln, fn, phone, unit, veh] of drivers) {
  db.prepare(
    `INSERT INTO drivers (matricule, last_name, first_name, phone, unit_id, vehicle_id, entry_date, daily_target_amount)
     VALUES (?,?,?,?,?,?,?,30000) ON CONFLICT(matricule) DO NOTHING`
  ).run(mat, ln, fn, phone, unitIds[unit], veh ? null : null, '2024-01-15');
  driverIds[mat] = db.prepare('SELECT id FROM drivers WHERE matricule=?').get(mat).id;
}

// ---------------------------------------------------------------- véhicules
const vehicles = [
  ['V001', 'A-123-B', 'IVECO', 'Trakker', 'camion', 'UN1'],
  ['V002', 'B-456-C', 'Mercedes', 'Actros', 'camion', 'UN1'],
  ['V003', 'C-789-D', 'Renault', 'Magnum', 'camion', 'UN2'],
  ['V004', 'D-012-E', 'Volvo', 'FH16', 'camion', 'UN1'],
];
const vehicleIds = {};
for (const [id, reg, brand, model, type, unit] of vehicles) {
  db.prepare(
    `INSERT INTO vehicles (vehicle_identifier, registration, brand, model, type, unit_id, daily_target_amount)
     VALUES (?,?,?,?,?,?,30000) ON CONFLICT(vehicle_identifier) DO NOTHING`
  ).run(id, reg, brand, model, type, unitIds[unit]);
  vehicleIds[id] = db.prepare('SELECT id FROM vehicles WHERE vehicle_identifier=?').get(id).id;
}

// ---------------------------------------------------------------- affectations (historique complet)
const assign = db.prepare(
  `INSERT INTO vehicle_assignments (vehicle_id, driver_id, start_at, done_by, note)
   VALUES (?,?,datetime('now','-30 days'),?,?) ON CONFLICT DO NOTHING`
);
const doneBy = userIds.resp1;
assign.run(vehicleIds.V001, driverIds.D001, doneBy, 'Affectation initiale');
assign.run(vehicleIds.V002, driverIds.D002, doneBy, 'Affectation initiale');
assign.run(vehicleIds.V003, driverIds.D003, userIds.resp2, 'Affectation initiale');
assign.run(vehicleIds.V004, driverIds.D005, doneBy, 'Affectation initiale');

// Fiches courantes
for (const [v, d] of [['V001', 'D001'], ['V002', 'D002'], ['V003', 'D003'], ['V004', 'D005']]) {
  db.prepare('UPDATE vehicles SET current_driver_id=? WHERE id=?').run(driverIds[d], vehicleIds[v]);
  db.prepare('UPDATE drivers SET vehicle_id=? WHERE id=?').run(vehicleIds[v], driverIds[d]);
}

// ---------------------------------------------------------------- objectifs (historique conservé)
db.prepare(
  `INSERT INTO daily_targets (scope_type, scope_id, amount, effective_date, created_by)
   VALUES ('driver',?,25000,'2024-01-01',?) ON CONFLICT DO NOTHING`
).run(driverIds.D001, userIds.admin);
db.prepare(
  `INSERT INTO daily_targets (scope_type, scope_id, amount, effective_date, created_by)
   VALUES ('driver',?,35000,'2025-06-01',?) ON CONFLICT DO NOTHING`
).run(driverIds.D002, userIds.admin);
db.prepare(
  `INSERT INTO daily_targets (scope_type, scope_id, amount, effective_date, created_by)
   VALUES ('vehicle',?,30000,'2024-03-01',?) ON CONFLICT DO NOTHING`
).run(vehicleIds.V001, userIds.admin);
db.prepare(
  `INSERT INTO daily_targets (scope_type, scope_id, amount, effective_date, created_by)
   VALUES ('global',NULL,20000,'2024-01-01',?) ON CONFLICT DO NOTHING`
).run(userIds.admin);

// ---------------------------------------------------------------- jours de repos
db.prepare(
  `INSERT INTO driver_rest_days (driver_id, rest_date, kind, status, justification, requested_by)
   VALUES (?, date('now','+2 days'), 'demande', 'en_attente', 'Repos hebdomadaire', ?) ON CONFLICT DO NOTHING`
).run(driverIds.D004, userIds.resp2);
db.prepare(
  `INSERT INTO driver_rest_days (driver_id, rest_date, kind, status, justification, approved_by, approved_at)
   VALUES (?, date('now','-1 days'), 'approuve', 'approuve', 'Repos hebdomadaire', ?, datetime('now')) ON CONFLICT DO NOTHING`
).run(driverIds.D003, userIds.resp2);

// ---------------------------------------------------------------- échéances + versements démo
const today = new Date().toISOString().slice(0, 10);
generateDailyCollections(db, today);
generateDailyCollections(db, new Date(Date.now() - 86400000).toISOString().slice(0, 10));

if (isDemo) {
  const makePayment = (driverId, vehicleId, amount, method, cashier, status) => {
    const ref = nextReceiptNumber(db, today);
    const info = db.prepare(
      `INSERT INTO payments (payment_ref, receipt_number, payment_date, payment_time, driver_id, vehicle_id,
        unit_id, amount, payment_method, cashier_id, note, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(`PAY-DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, ref, today,
      '10:30:00', driverId, vehicleId,
      db.prepare('SELECT unit_id FROM drivers WHERE id=?').get(driverId).unit_id,
      amount, method, cashier, 'Donnée démo SYAPTECH', status);
    return info.lastInsertRowid;
  };
  const p1 = makePayment(driverIds.D001, vehicleIds.V001, 20000, 'especes', userIds.caissier1, 'enregistre');
  const p2 = makePayment(driverIds.D002, vehicleIds.V002, 15000, 'wave', userIds.caissier1, 'en_attente_validation');
  makePayment(driverIds.D003, vehicleIds.V003, 15000, 'orange_money', userIds.caissier2, 'valide');
  makePayment(driverIds.D005, vehicleIds.V004, 10000, 'autre_mobile', userIds.caissier2, 'valide');

  // Caisse ouverte + clôture avec écart pour démonstration de l'alerte.
  const reg = db.prepare('INSERT INTO cash_registers (cashier_id, label) VALUES (?,?)').run(userIds.caissier1, 'Caisse principale');
  const sess = db.prepare(
    `INSERT INTO cash_sessions (cash_register_id, session_date, opened_by, opening_balance) VALUES (?,?,?,0)`
  ).run(reg.lastInsertRowid, today, userIds.caissier1);
  db.prepare(`UPDATE payments SET cash_session_id=? WHERE id IN (?,?)`).run(sess.lastInsertRowid, p1, p2);
  db.prepare(`UPDATE payments SET unit_id=? WHERE cash_session_id=?`).run(unitIds.UN1, sess.lastInsertRowid);
  db.prepare(`UPDATE payments SET unit_id=? WHERE cash_session_id=?`).run(unitIds.UN2, sess.lastInsertRowid);

  const fin = db.prepare(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='financier' LIMIT 1`).get();
  alertPendingValidation(db, { id: p2, receipt_number: db.prepare('SELECT receipt_number FROM payments WHERE id=?').get(p2).receipt_number, amount: 15000, unit_id: unitIds.UN1, driver_name: 'Sow Ibrahima' }, fin.id);
}

console.log(`Seed terminé. Données ${isDemo ? 'DÉMONSTRATION' : 'principales'} injectées.`);
console.log('Comptes : admin/Admin@ntl!2026, direction/Direction@ntl!2026, financier/Financier@ntl!2026,');
console.log('          caissier1/Caisse@ntl!2026, caissier2/Caisse@ntl!2026, resp1/Resp@ntl!2026, resp2/Resp@ntl!2026');
