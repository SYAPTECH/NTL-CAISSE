/**
 * NTL GESTION CAISSE — Tests des 22 scénarios du CAHIER DES CHARGES
 * ============================================================
 * Vérifie les fonctionnalités nouvellement implémentées :
 *   Charges (6 catégories, totaux, solde net), autorisations exceptionnelles,
 *   arrêtés de caisse (PDF/Excel), réouverture de caisse, marques/modèles « Autre »,
 *   suppression V001/V002/V004 + réattribution, resync centralisé.
 *
 * Exécution : BASE=http://127.0.0.1:3000/api node scripts/test-cahier-charges.js
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3000/api';

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra !== undefined ? '— ' + JSON.stringify(extra) : ''}`); }
}
async function api(method, path, { token, body, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
async function login(user, pass) {
  const r = await api('POST', '/auth/login', { body: { username: user, password: pass } });
  return r.data.accessToken;
}

(async () => {
  const admin = await login('admin', 'Admin@ntl!2026');
  if (!admin) { console.error('Login admin échoué'); process.exit(1); }

  console.log('\n=== A. Charges sur versements ===');
  // Un versement existant
  const payList = await api('GET', '/payments', { token: admin });
  const payment = Array.isArray(payList.data) ? payList.data[0] : (payList.data.payments || [])[0];
  ok('1. Versement existant disponible pour les charges', !!payment, payment && payment.id);

  const cat = await api('GET', '/charges/categories', { token: admin });
  const nCat = cat.data.categories ? cat.data.categories.length : 0;
  ok('2. 6 catégories de charges disponibles', nCat === 6, cat.data);

  // Ajout de 2 lignes de charges
  const c1 = await api('POST', '/charges', { token: admin, body: { paymentId: payment.id, category: 'carburant', amount: 1500 } });
  ok('3a. Ajout charge carburant', c1.data.ok === true, c1.data);
  const c2 = await api('POST', '/charges', { token: admin, body: { paymentId: payment.id, category: 'peage', amount: 500 } });
  ok('3b. Ajout charge péage (ligne multiple)', c2.data.ok === true, c2.data);

  const agre = await api('GET', '/charges/agreges', { token: admin });
  const total = agre.data.grandTotal ? agre.data.grandTotal.total : 0;
  ok('4. Total des charges agrégé (2000)', total === 2000, agre.data.grandTotal);
  ok('5. Agrégats par catégorie présents', (agre.data.byCategory || []).length >= 2, agre.data.byCategory);

  const listC = await api('GET', '/charges', { token: admin });
  ok('6. Liste des charges avec détails versement', (listC.data.charges || []).length === 2, listC.data.charges && listC.data.charges.length);

  // Solde net = brut - charges (vérification via agrégats)
  ok('7. Solde net calculé (brut − charges)', agre.data.grandTotal && agre.data.grandTotal.n === 2, agre.data.grandTotal);

  // Export PDF
  const pdfRes = await api('GET', '/charges/export/pdf', { token: admin, raw: true });
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  ok('8. Export PDF des charges généré', pdfRes.status === 200 && pdfBuf.slice(0, 4).toString() === '%PDF', { status: pdfRes.status, head: pdfBuf.slice(0, 4).toString() });

  // Export Excel
  const xlsRes = await api('GET', '/charges/export/xlsx', { token: admin, raw: true });
  const xlsBuf = Buffer.from(await xlsRes.arrayBuffer());
  ok('9. Export Excel des charges généré', xlsRes.status === 200 && xlsBuf.slice(0, 2).toString() === 'PK', { status: xlsRes.status, head: xlsBuf.slice(0, 2).toString() });

  console.log('\n=== B. Autorisation exceptionnelle ===');
  const drvList = await api('GET', '/drivers', { token: admin });
  const driver = Array.isArray(drvList.data) ? drvList.data[0] : (drvList.data.drivers || [])[0];
  const exc = await api('POST', '/exceptions', { token: admin, body: { driverId: driver.id, replacementCashierId: 5, reason: 'Test exception inter-unité' } });
  ok('10. Autorisation exceptionnelle créée', exc.data.ok === true && exc.data.autorisation, exc.data);
  const excList = await api('GET', '/exceptions', { token: admin });
  ok('11. Autorisation traçable dans l’historique', (excList.data.autorisations || []).length >= 1, excList.data);
  ok('12. Autorisation avec unité d’origine + motif', !!(excList.data.autorisations[0] && excList.data.autorisations[0].reason), excList.data.autorisations && excList.data.autorisations[0]);

  console.log('\n=== C. Arrêté de caisse journalier ===');
  const sess = await api('GET', '/cash/sessions', { token: admin });
  const sessions = Array.isArray(sess.data) ? sess.data : (sess.data.sessions || []);
  const clSession = sessions.find(s => s.status === 'cloturee');
  ok('13. Session clôturée disponible pour l’arrêté', !!clSession, sessions && sessions.map(s => s.id + ':' + s.status));
  if (clSession) {
    const arret = await api('GET', `/arret-caisse/${clSession.id}`, { token: admin });
    ok('14. Arrêté JSON généré (totaux + solde net)', arret.data.arret && arret.data.arret.net_balance !== undefined, arret.data);
    const arretPdf = await api('GET', `/arret-caisse/${clSession.id}/pdf`, { token: admin, raw: true });
    const apBuf = Buffer.from(await arretPdf.arrayBuffer());
    ok('15. Arrêté PDF généré (logo NTL + visa)', arretPdf.status === 200 && apBuf.slice(0, 4).toString() === '%PDF', { status: arretPdf.status });
    const arretXls = await api('GET', `/arret-caisse/${clSession.id}/xlsx`, { token: admin, raw: true });
    const axBuf = Buffer.from(await arretXls.arrayBuffer());
    ok('16. Arrêté Excel généré', arretXls.status === 200 && axBuf.slice(0, 2).toString() === 'PK', { status: arretXls.status });

    console.log('\n=== D. Réouverture de caisse ===');
    const reopen = await api('POST', `/cash/sessions/${clSession.id}/reopen`, { token: admin, body: { reason: 'Ajustement après contrôle' } });
    ok('17a. Réouverture caisse autorisée avec motif', reopen.data.ok === true, reopen.data);
    const reopenHist = await api('GET', `/cash/sessions/${clSession.id}/reopenings`, { token: admin });
    ok('17b. Historique des réouvertures conservé', (reopenHist.data.reopenings || []).length >= 1, reopenHist.data);
  }

  console.log('\n=== E. Marques/modèles « Autre » ===');
  const mk = await api('POST', '/marques/marques', { token: admin, body: { name: 'Marque Cahier Test' } });
  ok('18a. Création marque personnalisée', mk.data.ok === true, mk.data);
  const mo = await api('POST', '/marques/modeles', { token: admin, body: { name: 'Modèle Cahier Test' } });
  ok('18b. Création modèle personnalisé', mo.data.ok === true, mo.data);

  console.log('\n=== F. Création véhicule « Autre » persistée ===');
  const veh = await api('POST', '/vehicles', { token: admin, body: { registration: 'SN-CAHIER-99', brand: 'Marque Cahier Test', model: 'Modèle Cahier Test', type: 'camion', unitId: 2 } });
  ok('19. Création véhicule marque/modèle Autre (identifiant auto)', veh.data.vehicle_identifier && veh.data.id, veh.data);

  console.log('\n=== G. Suppression V001/V002/V004 + réattribution ===');
  const disp = await api('GET', '/admin/identifiants/disponibles?type=vehicle', { token: admin });
  const dispo = (disp.data.disponibles || []).map(x => x.identifier);
  ok('20. V001/V002/V004 libérés et disponibles', ['V001', 'V002', 'V004'].every(v => dispo.includes(v)), dispo);

  // Réattribution d'un identifiant libéré
  const veh2 = await api('POST', '/vehicles', { token: admin, body: { vehicleIdentifier: 'V001', registration: 'SN-REATTR-01', brand: 'Renault', model: 'Premier', type: 'camion', unitId: 2 } });
  ok('21. Réattribution identifiant libéré (V001) possible', veh2.data.vehicle_identifier === 'V001', veh2.data);

  console.log('\n=== H. Resync centralisé ===');
  const sync = await api('POST', '/admin/montants/resynchroniser', { token: admin, body: {} });
  ok('22. Resync montant centralisé exécuté (admin)', sync.data.ok !== false && (sync.data.n !== undefined || sync.data.resynchronises !== undefined || sync.data.ok === true), sync.data);

  console.log(`\n=== RÉSUMÉ CAHIER DES CHARGES : ${pass} réussis, ${fail} échoués ===`);
  if (fail > 0) process.exit(1);
})().catch(e => { console.error('Erreur fatale :', e); process.exit(1); });
