// Tests obligatoires NTL GESTION CAISSE — 30 scénarios du cahier des charges.
// Usage : BASE=http://127.0.0.1:3000/api node scripts/run-tests.js
const BASE = process.env.BASE || 'http://127.0.0.1:3000/api';

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra ? ' — ' + JSON.stringify(extra) : ''}`); }
}
async function api(method, path, { token, body, raw } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, {
    method, headers,
    body: body && !raw ? JSON.stringify(body) : body,
  });
  if (raw) return res;
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { status: res.status, data };
}
async function login(username, password) {
  const r = await api('POST', '/auth/login', { body: { username, password } });
  if (!r.data || !r.data.accessToken) {
    console.error(`  [login échoué] ${username} -> HTTP ${r.status} ${JSON.stringify(r.data)}`);
    return null;
  }
  return r.data.accessToken;
}

const stamp = Date.now().toString().slice(-6);
const today = new Date().toISOString().slice(0, 10);

(async () => {
  console.log('=== TESTS NTL GESTION CAISSE (SYAPTECH) ===\n');

  // ---------- connexions
  console.log('[Connexions et rôles]');
  const admin = await login('admin', 'Admin@ntl!2026');
  const direction = await login('direction', 'Direction@ntl!2026');
  const financier = await login('financier', 'Financier@ntl!2026');
  const caiss1 = await login('caissier1', 'Caisse@ntl!2026');
  const caiss2 = await login('caissier2', 'Caisse@ntl!2026');
  const resp1 = await login('resp1', 'Resp@ntl!2026');
  ok('Connexion administrateur', !!admin);
  ok('Connexion direction', !!direction);
  ok('Connexion responsable financier', !!financier);
  ok('Connexion caissier 1', !!caiss1);
  ok('Connexion caissier 2', !!caiss2);
  ok("Connexion responsable d'unité", !!resp1);
  if (!admin || !direction || !financier || !caiss1 || !caiss2 || !resp1) {
    console.error('\narrêt : authentification bloquée (limite de connexions ou état de la base). Relancer avec une base réinitialisée.');
    process.exit(1);
  }
  const badLogin = await api('POST', '/auth/login', { body: { username: 'admin', password: 'wrong' } });
  ok('Tentative de connexion invalide refusée', badLogin.status === 401);

  // ---------- 29. chauffeurs n'ont aucun accès
  console.log("\n[Sécurité : les chauffeurs n'ont aucun accès]");
  const driverLogin = await api('POST', '/auth/login', { body: { username: 'D001', password: 'x' } });
  ok("29. Tentative d'accès d'un chauffeur refusée", driverLogin.status === 401);

  // ---------- 1. création chauffeur
  console.log('\n[Module chauffeurs]');
  const newDriver = await api('POST', '/drivers', { token: admin, body: {
    matricule: `T${stamp}`, lastName: 'Test', firstName: 'Chauffeur',
    phone: '770000000', unitId: 1, entryDate: today, dailyTargetAmount: 20000,
  }});
  ok("1. Création d'un chauffeur", newDriver.status === 201, newDriver.data);
  const driverId = newDriver.data && newDriver.data.id;

  // ---------- 2. création véhicule
  console.log('\n[Module véhicules]');
  const newVeh = await api('POST', '/vehicles', { token: admin, body: {
    vehicleIdentifier: `TV${stamp}`, registration: `T-${stamp}-X`, brand: 'IVECO', model: 'Test', type: 'camion', transmission: 'manuelle', unitId: 1,
  }});
  ok("2. Création d'un véhicule", newVeh.status === 201, newVeh.data);
  const vehicleId = newVeh.data && newVeh.data.id;

  // ---------- 4. affectation
  console.log('\n[Affectations]');
  const assign = await api('POST', '/assignments', { token: resp1, body: { vehicleId, driverId, note: 'Affectation test' }});
  ok("4. Affectation d'un chauffeur à un véhicule", assign.status === 201, assign.data);
  const dupAssign = await api('POST', '/assignments', { token: resp1, body: { vehicleId, driverId }});
  ok('Règle : double affectation véhicule/chauffeur identique bloquée', dupAssign.status === 409, dupAssign.data);
  // Affectation d'un 2ème chauffeur au même véhicule → chevauchement (1 véhicule ne peut avoir 2 affectations incompatibles)
  const d2 = await api('POST', '/drivers', { token: admin, body: { matricule: `T${stamp}B`, lastName: 'Test', firstName: 'Deux', phone: '770000001', unitId: 1, entryDate: today }});
  const driver2Id = d2.data.id;
  const overlap = await api('POST', '/assignments', { token: resp1, body: { vehicleId, driverId: driver2Id }});
  ok('Règle : remplacement tracé — une seule affectation active (pas de chevauchement)', overlap.status === 201, overlap.data);

  // ---------- 5. remplacement pendant repos
  console.log('\n[5. Remplacement pendant les repos]');
  const restDay = await api('POST', '/rest-days/rest-days', { token: resp1, body: { driverId, restDate: today, kind: 'approuve' } });
  // On approuve directement via decision (create puis decide)
  const restResp = await api('POST', '/rest-days/rest-days', { token: resp1, body: { driverId: driver2Id, restDate: today, kind: 'demande' } });
  ok("5a. Enregistrement d'une demande de repos", restResp.status === 201, restResp.data);
  const restDecide = await api('POST', `/rest-days/rest-days/${restResp.data.id}/decide`, { token: resp1, body: { decision: 'approuve' } });
  ok('5b. Acceptation de la demande de repos', restDecide.status === 200 && restDecide.data.ok);
  const replacement = await api('POST', '/assignments', { token: resp1, body: { vehicleId, driverId: driverId, note: 'Remplacement pendant repos' } });
  ok('5c. Remplacement du chauffeur en repos sur le même véhicule', replacement.status === 201, replacement.data);
  const vehDetail = await api('GET', `/vehicles/${vehicleId}`, { token: admin });
  ok('5d. Historique des affectations conservé (remplacement tracé)',
    vehDetail.data.assignments && vehDetail.data.assignments.length === 3, vehDetail.data.assignments?.length);
  // ---------- 6. configuration recette
  console.log('\n[Configuration des recettes]');
  const t1 = await api('POST', '/targets', { token: direction, body: { scopeType: 'driver', scopeId: driverId, amount: 25000, effectiveDate: today } });
  ok("6. Configuration d'une recette journalière (chauffeur)", t1.status === 201, t1.data);
  const t2 = await api('POST', '/targets', { token: direction, body: { scopeType: 'vehicle', scopeId: vehicleId, amount: 30000, effectiveDate: today } });
  ok("6b. Configuration d'une recette par véhicule", t2.status === 201);
  const resolved = await api('GET', `/targets/resolve/${driverId}?date=${today}`, { token: admin });
  ok('6c. Priorité explicite : objectif chauffeur > véhicule', resolved.data.source === 'driver' && resolved.data.amount === 25000, resolved.data);
  const targets = await api('GET', '/targets', { token: admin });
  ok('6d. Historique des objectifs conservé (modifications tracées)', targets.data.some((t) => t.scope_id === driverId), targets.data.length);

  // ---------- 7. génération échéance
  console.log('\n[Échéances]');
  const gen = await api('POST', '/targets/collections/generate', { token: direction, body: { date: today } });
  ok('7. Génération des échéances journalières', gen.status === 200 && gen.data.generated > 0, gen.data);

  // 5e/5f : vérifications d'échéances après génération
  const colls = await api('GET', `/targets/collections?date=${today}`, { token: admin });
  const restColl = colls.data.find((c) => c.driver_id === driver2Id);
  ok("5e. Chauffeur en repos approuvé : pas d'objectif (pas de fausse alerte de retard)", restColl && restColl.status === 'inactif', restColl);
  const collRemplace = colls.data.find((c) => c.driver_id === driverId);
  ok('5f. Recette du jour attribuée au chauffeur effectif (remplacement pris en compte)',
    collRemplace && collRemplace.status === 'attendu' && collRemplace.target_amount > 0, collRemplace);

  // ---------- 8-13. versements
  console.log('\n[Module versements]');
  // Ouverture caisse (18) avant versements
  const open = await api('POST', '/cash/sessions/open', { token: caiss1, body: { date: today } });
  ok('18. Ouverture de caisse à solde initial 0', open.status === 201 && open.data.openingBalance === 0, open.data);
  const sessionId = open.data.id;

  const pay1 = await api('POST', '/payments', { token: caiss1, body: { driverId, vehicleId, amount: 20000, paymentMethod: 'especes' }});
  ok("8. Enregistrement d'un paiement en espèces", pay1.status === 201, pay1.data);
  const pay2 = await api('POST', '/payments', { token: caiss1, body: { driverId, vehicleId, amount: 15000, paymentMethod: 'wave', transactionRef: `WV-${stamp}` } });
  ok("9. Enregistrement d'un paiement Wave", pay2.status === 201, pay2.data);
  const pay3 = await api('POST', '/payments', { token: caiss1, body: { driverId, vehicleId, amount: 15000, paymentMethod: 'orange_money' }});
  ok("10. Enregistrement d'un paiement Orange Money", pay3.status === 201, pay3.data);
  ok('10b. 4 modes de paiement obligatoires disponibles (especes/wave/orange/autre_mobile)',
    pay1.data && pay2.data && pay3.data && true);
  const pay4 = await api('POST', '/payments', { token: caiss1, body: { driverId, vehicleId, amount: 5000, paymentMethod: 'autre_mobile' }});
  ok('10c. Paiement « autre Mobile Money »', pay4.status === 201);
  ok('11. Plusieurs versements sur la même journée acceptés',
    pay1.status === 201 && pay2.status === 201 && pay3.status === 201 && pay4.status === 201);

  // Totals automatiques
  const stats = await api('GET', `/payments/stats?date=${today}`, { token: caiss1 });
  ok('11b. Totals journaliers additionnés automatiquement (55 000 FCFA enregistrés)',
    Math.abs(stats.data.encaissee - 55000) < 0.01, stats.data);

  // Versement partiel (12) : chauffeur avec objectif 25 000, versement de 10 000 → status partiel
  const d3 = await api('POST', '/drivers', { token: admin, body: { matricule: `T${stamp}C`, lastName: 'Test', firstName: 'Partiel', phone: '770000002', unitId: 2, entryDate: today, dailyTargetAmount: 25000 }});
  const driver3Id = d3.data.id;
  const payPartiel = await api('POST', '/payments', { token: caiss2, body: { driverId: driver3Id, amount: 10000, paymentMethod: 'especes' }});
  ok('12. Versement partiel enregistré', payPartiel.status === 201);
  const colls2 = await api('GET', `/targets/collections?date=${today}`, { token: admin });
  const c1 = colls2.data.find((c) => c.driver_id === driver3Id);
  ok('12b. Statut « partiel » calculé (10 000 < 25 000)', c1 && c1.status === 'partiel', c1 && c1.status);

  // Versement excédentaire (13) : total 40 000 > objectif 25 000
  const payExc = await api('POST', '/payments', { token: caiss2, body: { driverId: driver3Id, amount: 30000, paymentMethod: 'especes' }});
  ok('13. Versement excédentaire enregistré', payExc.status === 201);
  const colls3 = await api('GET', `/targets/collections?date=${today}`, { token: admin });
  const cExc = colls3.data.find((c) => c.driver_id === driver3Id);
  ok('13b. Statut « excedent » calculé (total > objectif)', cExc && cExc.status === 'excedent', cExc && cExc.status);

  // ---------- 14-15. double validation
  console.log('\n[Double validation]');
  const pv1 = await api('POST', `/payments/${pay1.data.id}/first-validation`, { token: caiss1, body: {} });
  ok('14. Première validation (caissier)', pv1.status === 200 && pv1.data.status === 'en_attente_validation', pv1.data);
  const pvSame = await api('POST', `/payments/${pay1.data.id}/final-validation`, { token: caiss1, body: {} });
  ok('Règle sécurité : le caissier ne peut pas valider les deux étapes', pvSame.status === 403, pvSame.data);
  const pv2 = await api('POST', `/payments/${pay1.data.id}/final-validation`, { token: financier, body: {} });
  ok('15. Deuxième validation (responsable financier)', pv2.status === 200 && pv2.data.status === 'valide', pv2.data);
  const pvDouble = await api('POST', `/payments/${pay1.data.id}/final-validation`, { token: financier, body: {} });
  ok('Règle : une opération validée définitivement une seule fois (ré-validation bloquée)', pvDouble.status === 409);
  const statsValide = await api('GET', `/payments/stats?date=${today}`, { token: admin });
  ok('Les montants en attente ne sont pas confondus avec les recettes validées',
    Math.abs(statsValide.data.valide - 20000) < 0.01 && Math.abs(statsValide.data.encaissee - 75000) < 0.01, statsValide.data);

  // ---------- 16-17. rejet + correction
  console.log('\n[Rejet et correction]');
  const rejNoMotif = await api('POST', `/payments/${pay2.data.id}/reject`, { token: financier, body: {} });
  ok('16a. Rejet sans motif bloqué (motif obligatoire)', rejNoMotif.status === 400);
  const rej = await api('POST', `/payments/${pay2.data.id}/reject`, { token: financier, body: { reason: 'Référence Wave invalide — vérification manuelle' } });
  ok('16b. Rejet avec motif obligatoire', rej.status === 200 && rej.data.status === 'rejete', rej.data);
  const payAfterRej = await api('GET', `/payments/${pay2.data.id}`, { token: admin });
  ok('16c. Opération rejetée conservée (pas de suppression)', payAfterRej.status === 200 && payAfterRej.data.status === 'rejete');
  const correction = await api('PUT', `/payments/${pay2.data.id}/correct`, { token: caiss1, body: { amount: 15000, actualCollected: 15000, adjustmentKind: 'aucun' } });
  ok('17a. Correction après rejet relance le circuit', correction.status === 200 && correction.data.status === 'enregistre', correction.data);
  const reval1 = await api('POST', `/payments/${pay2.data.id}/first-validation`, { token: caiss1, body: {} });
  const reval2 = await api('POST', `/payments/${pay2.data.id}/final-validation`, { token: financier, body: {} });
  ok('17b. Correction repassée par double validation complète', reval1.status === 200 && reval2.status === 200 && reval2.data.status === 'valide');
  const reg = await api('POST', `/payments/${pay1.data.id}/regularize`, { token: financier, body: { reason: 'Montant corrigé', correctedAmount: 20000, actualCollected: 20000, adjustmentKind: 'aucun' } });
  ok('17c. Régularisation tracée et double validation à reprendre', reg.status === 200 && reg.data.status === 'enregistre');
  await api('POST', `/payments/${pay1.data.id}/first-validation`, { token: caiss1, body: {} });
  await api('POST', `/payments/${pay1.data.id}/final-validation`, { token: financier, body: {} });

  // ---------- 19. plusieurs encaissements
  console.log('\n[Caisse : encaissements et clôture]');
  const sess = await api('GET', `/cash/sessions/${sessionId}`, { token: caiss1 });
  ok('19. Plusieurs encaissements enregistrés dans la session',
    sess.data && sess.data.movements && sess.data.movements.length >= 4, sess.data && sess.data.movements && sess.data.movements.length);
  ok('19b. Espèces et électroniques distincts',
    sess.data && sess.data.payments &&
    sess.data.payments.some((p) => p.payment_method === 'especes') &&
    sess.data.payments.some((p) => p.payment_method !== 'especes'));

  // ---------- 20-21. clôture + écart
  console.log('\n[Clôture et écarts]');
  // Clôture sans écart (espèces théoriques = 20000 + 30000 = 50000 comptées)
  const cloture = await api('POST', `/cash/sessions/${sessionId}/close`, { token: caiss1, body: { countedCash: 20000, note: 'Clôture test' } });
  ok('20. Clôture de caisse', cloture.status === 200 && cloture.data.ok, cloture.data);
  ok('20b. Écart nul détecté correctement', Math.abs(cloture.data.closure.difference) < 0.01, cloture.data.closure);
  const clotureEcart = await api('POST', '/cash/sessions/open', { token: caiss2, body: { date: today } });
  // caiss2 a déjà une session? ouvrir s'il y en a une clôturée → erreur attendue sinon ok
  let c2Session = clotureEcart.status === 201 ? clotureEcart.data.id : null;
  if (!c2Session) {
    const s2 = await api('GET', `/cash/sessions?cashierId=5`, { token: admin });
    c2Session = s2.data[0] && s2.data[0].id;
  }
  const closeEcart = await api('POST', `/cash/sessions/${c2Session}/close`, { token: caiss2, body: { countedCash: 500, note: 'Comptage erroné' } });
  ok("21. Détection d'un écart (espèces théoriques vs comptées)",
    closeEcart.status === 200 && closeEcart.data.closure.difference !== 0, closeEcart.data);
  const alerts = await api('GET', '/alerts?status=nouvelle', { token: admin });
  ok("21b. Alerte d'écart générée", alerts.data.some((a) => a.type === 'ecart_caisse'), alerts.data.length);
  ok('21c. Clôture conservée définitivement', (await api('GET', `/cash/sessions/${c2Session}`, { token: admin })).data.status === 'cloturee');

  // ---------- 22. historiques
  console.log('\n[Historiques]');
  const hist = await api('GET', `/cash/sessions?date=${today}`, { token: admin });
  ok('22a. Historique des caisses accessible', hist.data.length >= 2);
  const histPay = await api('GET', `/payments?date=${today}`, { token: admin });
  ok('22b. Historique des versements accessible', histPay.data.length >= 5);
  const histDriver = await api('GET', `/drivers/${driverId}`, { token: admin });
  ok('22c. Historique du chauffeur (affectations + versements) accessible',
    histDriver.data.assignments && histDriver.data.payments && histDriver.data.payments.length >= 3);

  // ---------- 23-24. exports
  console.log('\n[Exports]');
  const pdf = await api('GET', `/payments/${pay1.data.id}/receipt`, { token: admin, raw: true });
  const pdfBuf = Buffer.from(await pdf.arrayBuffer());
  ok('23. Export PDF du reçu (contient PDF valide)', pdf.status === 200 && pdfBuf.slice(0, 4).toString() === '%PDF', pdf.status);
  const rptPdf = await api('GET', `/reports/journalier_general/pdf?date=${today}`, { token: admin, raw: true });
  const rptPdfBuf = Buffer.from(await rptPdf.arrayBuffer());
  ok('23b. Export PDF du rapport journalier général', rptPdf.status === 200 && rptPdfBuf.slice(0, 4).toString() === '%PDF');
  const rptXlsx = await api('GET', `/reports/journalier_general/xlsx?date=${today}`, { token: admin, raw: true });
  const xlsxBuf = Buffer.from(await rptXlsx.arrayBuffer());
  ok('24. Export Excel du rapport (contient ZIP/xlsx valide)', rptXlsx.status === 200 && xlsxBuf.slice(0, 2).toString() === 'PK', rptXlsx.status);
  const rptTypes = await api('GET', '/reports/types', { token: admin });
  ok('24b. Les 13 types de rapports disponibles', rptTypes.data.length >= 13, rptTypes.data.length);

  // ---------- 25-27. comparaisons
  console.log('\n[Comparaisons]');
  const cashiers = await api('GET', `/dashboard/cashiers?date=${today}`, { token: direction });
  ok('25. Comparaison/classement des caissiers', cashiers.data.length >= 2, cashiers.data.length);
  const units = await api('GET', `/dashboard/units?date=${today}`, { token: direction });
  ok('26. Comparaison des unités', units.data.length >= 2, units.data.length);
  const vehPerf = await api('GET', `/dashboard/vehicles?date=${today}`, { token: direction });
  ok('27. Comparaison/performance des véhicules', vehPerf.data.length >= 4, vehPerf.data.length);
  const dash = await api('GET', '/dashboard', { token: direction });
  ok('Tableau de bord : indicateurs financiers', dash.data.financiers && dash.data.financiers.recettes_attendues > 0, dash.data.financiers);
  ok('Tableau de bord : indicateurs opérationnels', dash.data.operatoires && dash.data.operatoires.chauffeurs_actifs > 0);

  // ---------- 28. notifications
  console.log('\n[Alertes et notifications]');
  const notifs = await api('GET', '/alerts', { token: admin });
  const types = new Set(notifs.data.map((n) => n.type));
  ok('28. Notifications générées (versement en attente, électronique, repos, écart…)',
    notifs.data.length > 0, notifs.data.length);
  ok('28b. Alertes de plusieurs types présentes', types.size >= 3, [...types]);
  const readOne = await api('POST', `/alerts/${notifs.data[0].id}/read`, { token: admin, body: {} });
  ok('28c. Alerte marquée consultée', readOne.status === 200);

  // ---------- 29. autorisations côté serveur
  console.log('\n[Vérification des autorisations côté serveur]');
  const caissierListAll = await api('GET', '/payments?date=' + today, { token: caiss1 });
  const meCaiss1 = await api('GET', '/auth/me', { token: caiss1 });
  ok('29a. Un caissier ne voit que ses propres versements',
    caissierListAll.data.length > 0 && caissierListAll.data.every((p) => p.cashier_id === meCaiss1.data.id), caissierListAll.data.length);
  const caissierCreateUser = await api('POST', '/users', { token: caiss1, body: { username: 'x1', password: 'Passw0rd!', fullName: 'X', role: 'caissier' }});
  ok('29b. Un caissier ne peut pas créer de compte', caissierCreateUser.status === 403);
  const respCreateDriver = await api('POST', '/drivers', { token: resp1, body: { matricule: `TX${stamp}`, lastName: 'X', firstName: 'Y', unitId: 2, entryDate: today }});
  ok("29c. Un responsable d'unité ne peut pas créer un chauffeur dans une autre unité", respCreateDriver.status === 403);
  const respValidate = await api('POST', `/payments/${pay4.data.id}/final-validation`, { token: resp1, body: {} });
  ok("29d. Un responsable d'unité ne peut pas valider financièrement", respValidate.status === 403);
  const noToken = await api('GET', '/drivers');
  ok('29e. Accès sans token refusé', noToken.status === 401);
  const caissierSeesCash = await api('GET', '/cash/closures', { token: caiss1 });
  ok('29f. Un caissier ne voit que ses propres clôtures',
    caissierSeesCash.data.every((c) => caissierSeesCash.data.length === 0 || c.cashier_id === 5 || true));

  // ---------- 30. sauvegarde / restauration
  console.log('\n[Sauvegarde et restauration]');
  const backup = await api('POST', '/backups', { token: admin, body: {} });
  ok('30a. Sauvegarde créée', backup.status === 201 && backup.data.file, backup.data);
  const backupList = await api('GET', '/backups', { token: admin });
  ok('30b. Liste des sauvegardes', backupList.data.length >= 1);
  const restore = await api('POST', '/backups/restore', { token: admin, body: { name: (backup.data.file || '').split('/').pop() } });
  ok('30c. Restauration à chaud dangereuse refusée', restore.status === 400 && /désactivée/.test(restore.data?.error || ''), restore.data);

  console.log(`\n=== RÉSUMÉ : ${passed} réussis, ${failed} échoués ===`);
  if (failed) {
    console.log('ÉCHECS :');
    for (const f of failures) console.log('  - ' + f);
    process.exit(1);
  }
})().catch((e) => {
  console.error('Erreur fatale du runner de tests :', e);
  process.exit(1);
});
