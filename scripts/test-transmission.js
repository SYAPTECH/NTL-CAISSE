// Tests spécifiques : TYPE DE TRANSMISSION des véhicules.
// Manuelle / Automatique — obligatoire à la création, modifiable, affiché, conservé.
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

const stamp = Date.now().toString().slice(-6);

(async () => {
  const admin = await login('admin', 'Admin@ntl!2026');
  const resp1 = await login('resp1', 'Resp@ntl!2026');

  console.log('\n[1. Obligatoire à la création]');
  // Absence de transmission → refus 400.
  const noTrans = await api('POST', '/api/vehicles', { token: resp1, body: { registration: `TR-${stamp}-1`, brand: 'SUZUKI', model: 'DZIRE', type: 'berline' } });
  ok('Création sans transmission → 400', noTrans.status === 400, noTrans.data);

  // Valeur invalide → refus 400.
  const badTrans = await api('POST', '/api/vehicles', { token: resp1, body: { registration: `TR-${stamp}-2`, brand: 'SUZUKI', model: 'DZIRE', type: 'berline', transmission: 'electric' } });
  ok('Création avec transmission invalide → 400', badTrans.status === 400, badTrans.data);

  console.log('\n[2. Création manuelle + automatique OK]');
  const vManuel = await api('POST', '/api/vehicles', { token: resp1, body: { registration: `TR-${stamp}-3`, brand: 'SUZUKI', model: 'DZIRE', type: 'berline', transmission: 'manuelle' } });
  ok('Création manuelle (Manuelle) → 201', vManuel.status === 201, vManuel.data);

  const vAuto = await api('POST', '/api/vehicles', { token: resp1, body: { registration: `TR-${stamp}-4`, brand: 'TOYOTA', model: 'VITZ', type: 'berline', transmission: 'automatique' } });
  ok('Création automatique (Automatique) → 201', vAuto.status === 201, vAuto.data);

  console.log('\n[3. Enregistrement + récupération en BDD]');
  const vManuelId = vManuel.data && vManuel.data.id;
  const vAutoId = vAuto.data && vAuto.data.id;

  const detailManuel = await api('GET', `/api/vehicles/${vManuelId}`, { token: admin });
  ok('Fiche détaillée : transmission = manuelle', detailManuel.data && detailManuel.data.transmission === 'manuelle', detailManuel.data && detailManuel.data.transmission);

  const detailAuto = await api('GET', `/api/vehicles/${vAutoId}`, { token: admin });
  ok('Fiche détaillée : transmission = automatique', detailAuto.data && detailAuto.data.transmission === 'automatique', detailAuto.data && detailAuto.data.transmission);

  // Affichage dans la liste.
  const list = await api('GET', '/api/vehicles', { token: resp1 });
  const rowM = (list.data || []).find((v) => v.id === vManuelId);
  const rowA = (list.data || []).find((v) => v.id === vAutoId);
  ok('Liste : transmission visible (manuelle)', rowM && rowM.transmission === 'manuelle', rowM && rowM.transmission);
  ok('Liste : transmission visible (automatique)', rowA && rowA.transmission === 'automatique', rowA && rowA.transmission);

  console.log('\n[4. Modification ultérieure]');
  // Passer automatique → manuelle.
  const modif = await api('PUT', `/api/vehicles/${vAutoId}`, { token: resp1, body: { transmission: 'manuelle' } });
  ok('Modification transmission → OK', modif.status === 200, modif.data);
  const detailModif = await api('GET', `/api/vehicles/${vAutoId}`, { token: admin });
  ok('Modification enregistrée (automatique → manuelle)', detailModif.data && detailModif.data.transmission === 'manuelle', detailModif.data && detailModif.data.transmission);

  // Transmission invalide en modification → refus.
  const modifBad = await api('PUT', `/api/vehicles/${vManuelId}`, { token: resp1, body: { transmission: 'noire' } });
  ok('Modification transmission invalide → 400', modifBad.status === 400, modifBad.data);

  console.log('\n[5. Conservation aux réaffectations / affectations]');
  // Affectation + récupération : la transmission est conservée.
  const drv = await api('POST', '/api/drivers', { token: resp1, body: { matricule: `TR-D${stamp}`, lastName: 'Trans', firstName: 'Test', entryDate: new Date().toISOString().slice(0, 10), unitId: 1, vehicleId: vManuelId } });
  ok('Chauffeur affecté au véhicule (transmission manuelle)', drv.status === 201, drv.data);
  const detailAff = await api('GET', `/api/vehicles/${vManuelId}`, { token: admin });
  ok('Transmission conservée après affectation', detailAff.data && detailAff.data.transmission === 'manuelle', detailAff.data && detailAff.data.transmission);

  console.log('\n[6. Anciennes données : « Non renseigné » temporaire]');
  // Un véhicule existant (créé avant la migration) garde « Non renseigné ».
  const oldVeh = await api('GET', '/api/vehicles', { token: admin });
  const old = (oldVeh.data || []).find((v) => v.transmission === 'Non renseigné');
  ok('Véhicule ancien porte « Non renseigné »', !!old, 'aucun véhicule ancien trouvé');
  // Modification possible de la valeur.
  if (old) {
    const upd = await api('PUT', `/api/vehicles/${old.id}`, { token: admin, body: { transmission: 'automatique' } });
    ok('Véhicule ancien : mise à jour transmission possible', upd.status === 200, upd.data);
    const after = await api('GET', `/api/vehicles/${old.id}`, { token: admin });
    ok('Véhicule ancien : nouvelle valeur enregistrée', after.data && after.data.transmission === 'automatique', after.data && after.data.transmission);
  }

  console.log(`\n=== RÉSULTAT : ${okCount} réussis, ${failCount} échoués ===`);
  process.exit(failCount ? 1 : 0);
})();
