// Tests spécifiques : ajout véhicule auto/manuel, anti-doublon, exceptions de montant.
const BASE = 'http://localhost:3000';

async function api(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { status: res.status, data };
}

let okCount = 0, failCount = 0;
function ok(name, cond, extra) {
  if (cond) { okCount++; console.log('  ✓', name); }
  else { failCount++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}

async function login(u, p) {
  const r = await api('POST', '/api/auth/login', { body: { username: u, password: p } });
  return r.data && r.data.accessToken;
}

(async () => {
  const admin = await login('admin', 'Admin@ntl!2026');
  const resp1 = await login('resp1', 'Resp@ntl!2026');
  const resp2 = await login('resp2', 'Resp@ntl!2026');
  const financier = await login('financier', 'Financier@ntl!2026');

  console.log('\n[1. Ajout automatique de véhicules]');
  // Ajout auto par resp1 (unité 1)
  const v1 = await api('POST', '/api/vehicles', { token: resp1, body: { registration: 'AB-100-01', brand: 'SUZUKI', model: 'DZIRE', type: 'berline', transmission: 'manuelle' } });
  ok('Ajout auto véhicule 1 (resp1)', v1.status === 201, v1.data);
  ok('Numéro auto attribué (V00x)', v1.data && /^V\d{3}$/.test(v1.data.vehicle_identifier), v1.data && v1.data.vehicle_identifier);

  // Ajout auto simultané (doublon impossible même en parallèle)
  const [v2, v3] = await Promise.all([
    api('POST', '/api/vehicles', { token: resp1, body: { registration: 'AB-100-02', brand: 'TOYOTA', model: 'VITZ', type: 'berline', transmission: 'manuelle' } }),
    api('POST', '/api/vehicles', { token: resp1, body: { registration: 'AB-100-03', brand: 'SUZUKI', model: 'CELERIO', type: 'berline', transmission: 'manuelle' } }),
  ]);
  ok('Ajout auto simultané (resp1) 2 véhicules', v2.status === 201 && v3.status === 201, [v2.data, v3.data]);
  ok('Identifiants distincts (anti-doublon simultané)', v2.data.vehicle_identifier !== v3.data.vehicle_identifier && v2.data.vehicle_identifier !== v1.data.vehicle_identifier,
    [v1.data.vehicle_identifier, v2.data.vehicle_identifier, v3.data.vehicle_identifier]);

  console.log('\n[2. Ajout manuel de véhicules]');
  const vManuel = await api('POST', '/api/vehicles', { token: resp1, body: { vehicleIdentifier: 'V050', registration: 'AB-200-01', brand: 'SUZUKI', model: 'SPRESSO', type: 'pick-up', transmission: 'manuelle' } });
  ok('Ajout manuel véhicule avec numéro saisi (V050)', vManuel.status === 201 && vManuel.data.vehicle_identifier === 'V050', vManuel.data);

  console.log('\n[3. Vérification doublon]');
  // Vérification immédiate côté serveur
  const check = await api('GET', '/api/vehicles/check-identifier?identifier=V050', { token: resp1 });
  ok('Vérification identifiant déjà attribué → non disponible', check.status === 200 && check.data.available === false, check.data);
  const checkOk = await api('GET', '/api/vehicles/check-identifier?identifier=V099', { token: resp1 });
  ok('Vérification identifiant libre → disponible', checkOk.status === 200 && checkOk.data.available === true, checkOk.data);
  // Refus de création en doublon
  const vDoublon = await api('POST', '/api/vehicles', { token: resp1, body: { vehicleIdentifier: 'V050', registration: 'AB-200-02', brand: 'SUZUKI', model: 'SPRESSO', type: 'pick-up', transmission: 'manuelle' } });
  ok('Refus création doublon (409)', vDoublon.status === 409, vDoublon.data);
  ok('Message explicatif de doublon', vDoublon.data && /déjà attribué|Choisissez/.test(vDoublon.data.error || ''), vDoublon.data);

  console.log('\n[4. Montant automatique à la création]');
  // Le montant central doit être appliqué automatiquement à la création.
  // Définir un montant central d'abord.
  const setMontant = await api('PUT', '/api/admin/montants', { token: admin, body: { amount: 30000, note: 'Test montant' } });
  ok('Montant central défini (30000)', setMontant.status === 200 && setMontant.data.newAmount === 30000, setMontant.data);

  // Création chauffeur : montant auto-appliqué
  const ch = await api('POST', '/api/drivers', { token: resp1, body: { lastName: 'Test', firstName: 'Auto', entryDate: new Date().toISOString().slice(0, 10), phone: '770000111' } });
  ok('Chauffeur créé', ch.status === 201, ch.data);
  const chGet = await api('GET', `/api/drivers/${ch.data.id}`, { token: admin });
  ok('Montant auto-appliqué au chauffeur (30000)', chGet.data.daily_target_amount === 30000, chGet.data.daily_target_amount);

  // Création véhicule : montant auto-appliqué
  const vAutoMontant = await api('POST', '/api/vehicles', { token: resp1, body: { registration: 'AB-300-01', brand: 'TOYOTA', model: 'VITZ', type: 'berline', transmission: 'manuelle' } });
  const vAutoGet = await api('GET', `/api/vehicles/${vAutoMontant.data.id}`, { token: admin });
  ok('Montant auto-appliqué au véhicule (30000)', vAutoGet.data.daily_target_amount === 30000, vAutoGet.data.daily_target_amount);

  console.log('\n[5. Synchronisation générale du montant]');
  const setMontant2 = await api('PUT', '/api/admin/montants', { token: admin, body: { amount: 45000, note: 'Test augmentation' } });
  ok('Montant central augmenté (45000)', setMontant2.status === 200 && setMontant2.data.newAmount === 45000, setMontant2.data);
  const ch2 = await api('GET', `/api/drivers/${ch.data.id}`, { token: admin });
  ok('Chauffeur synchronisé (45000)', ch2.data.daily_target_amount === 45000, ch2.data.daily_target_amount);
  const v2Get = await api('GET', `/api/vehicles/${v1.data.id}`, { token: admin });
  ok('Véhicule synchronisé (45000)', v2Get.data.daily_target_amount === 45000, v2Get.data.daily_target_amount);

  console.log('\n[6. Exception de montant — protégée des synchros]');
  // Marquer une exception sur le chauffeur et le véhicule.
  const excCh = await api('PUT', `/api/drivers/${ch.data.id}`, { token: admin, body: { dailyTargetAmount: 12000, targetException: true } });
  ok('Exception chauffeur définie (12000, protégée)', excCh.status === 200, excCh.data);
  const excV = await api('PUT', `/api/vehicles/${v1.data.id}`, { token: admin, body: { dailyTargetAmount: 18000, targetException: true } });
  ok('Exception véhicule définie (18000, protégée)', excV.status === 200, excV.data);

  // Nouvelle sync générale : ne doit pas écraser les exceptions.
  const setMontant3 = await api('PUT', '/api/admin/montants', { token: admin, body: { amount: 60000, note: 'Test sync' } });
  ok('Montant central modifié (60000)', setMontant3.status === 200, setMontant3.data);
  const chExc = await api('GET', `/api/drivers/${ch.data.id}`, { token: admin });
  ok('Exception chauffeur PRESERVEE (12000, non écrasée)', chExc.data.daily_target_amount === 12000, chExc.data.daily_target_amount);
  const vExc = await api('GET', `/api/vehicles/${v1.data.id}`, { token: admin });
  ok('Exception véhicule PRESERVEE (18000, non écrasée)', vExc.data.daily_target_amount === 18000, vExc.data.daily_target_amount);
  // Créer un autre chauffeur (non exceptionnel) pour vérifier la sync générale.
  const chAutre = await api('POST', '/api/drivers', { token: resp1, body: { lastName: 'Test', firstName: 'Sync', entryDate: new Date().toISOString().slice(0, 10), phone: '770000222' } });
  const chNorm = await api('GET', `/api/drivers/${chAutre.data.id}`, { token: admin });
  ok('Autres chauffeurs synchronisés (60000)', chNorm.data.daily_target_amount === 60000, chNorm.data.daily_target_amount);

  console.log('\n[7. Rétablissement du montant général]');
  const retabliCh = await api('PUT', `/api/drivers/${ch.data.id}`, { token: admin, body: { targetException: false } });
  ok('Exception chauffeur supprimée', retabliCh.status === 200, retabliCh.data);
  const chRetabli = await api('GET', `/api/drivers/${ch.data.id}`, { token: admin });
  ok('Chauffeur rebasé au montant général (60000)', chRetabli.data.daily_target_amount === 60000, chRetabli.data.daily_target_amount);
  const retabliV = await api('PUT', `/api/vehicles/${v1.data.id}`, { token: admin, body: { targetException: false } });
  ok('Exception véhicule supprimée', retabliV.status === 200, retabliV.data);
  const vRetabli = await api('GET', `/api/vehicles/${v1.data.id}`, { token: admin });
  ok('Véhicule rebasé au montant général (60000)', vRetabli.data.daily_target_amount === 60000, vRetabli.data.daily_target_amount);

  console.log('\n[8. Identifiant immuable + suppression + réattribution]');
  // Modification : l'identifiant ne doit pas être modifié.
  await api('PUT', `/api/vehicles/${vManuel.data.id}`, { token: resp1, body: { brand: 'SUZUKI', model: 'SPRESSO', type: 'pick-up', transmission: 'manuelle' } });
  const vModif = await api('GET', `/api/vehicles/${vManuel.data.id}`, { token: admin });
  ok('Identifiant inchangé après modification', vModif.data.vehicle_identifier === 'V050', vModif.data.vehicle_identifier);

  // Suppression + réattribution du numéro.
  const del = await api('DELETE', `/api/vehicles/${vManuel.data.id}`, { token: resp1 });
  ok('Véhicule supprimé (logique)', del.status === 200, del.data);
  const vReattribue = await api('POST', '/api/vehicles', { token: resp1, body: { vehicleIdentifier: 'V050', registration: 'AB-400-01', brand: 'SUZUKI', model: 'SPRESSO', type: 'pick-up', transmission: 'manuelle' } });
  ok('Numéro réattribué après suppression (V050)', vReattribue.status === 201 && vReattribue.data.vehicle_identifier === 'V050', vReattribue.data);

  console.log('\n[9. Historique des changements de montant]');
  const hist = await api('GET', '/api/admin/montants/historique', { token: admin });
  ok('Historique des changements de montant disponible', hist.status === 200 && Array.isArray(hist.data.historique) && hist.data.historique.length >= 3, hist.data.historique && hist.data.historique.length);

  console.log('\n[10. Isolement / droits — responsable unité]');
  // resp2 ne doit pas voir les véhicules de l'unité 1.
  const list2 = await api('GET', '/api/vehicles', { token: resp2 });
  const v1In2 = (list2.data || []).some((v) => v.id === v1.data.id);
  ok("resp2 ne voit pas les vehicules de l'unite 1", !v1In2, list2.data && list2.data.length);

  console.log(`\n=== RÉSUMÉ : ${okCount} réussis, ${failCount} échoués ===`);
  process.exit(failCount > 0 ? 1 : 0);
})();
