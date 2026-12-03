'use strict';
// Test uniquement sur une base fictive marquée et une API locale.
const assert=require('node:assert/strict'),Database=require('better-sqlite3'),jwt=require('jsonwebtoken');
const file=process.env.TEST_DB,base=process.env.TEST_BASE;
if(!/^\/tmp\/ntl-repos-absence-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||'') || base!=='http://127.0.0.1:4462')throw Error('Environnement fictif requis');
const db=new Database(file);assert(db.prepare('SELECT 1 FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const user=n=>db.prepare('SELECT u.*, r.code role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=?').get(n);
const admin=user('admin'),manager=user('resp1'),other=user('resp2'),cashier=user('caissier1');
const d1=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(manager.unit_id),d2=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(other.unit_id);assert(d1&&d2);
const add=db.prepare("INSERT INTO absence_requests(driver_id,absence_date,reason) VALUES(?,'2042-01-01',?)");const a1=add.run(d1.id,'UNITE-UNE-FICTIVE').lastInsertRowid,a2=add.run(d2.id,'UNITE-DEUX-FICTIVE').lastInsertRowid;
const addRest=db.prepare("INSERT INTO driver_rest_days(driver_id,rest_date,kind,status) VALUES(?,'2042-01-01','demande','en_attente')");const r1=addRest.run(d1.id).lastInsertRowid,r2=addRest.run(d2.id).lastInsertRowid;
const token=u=>jwt.sign({sub:u.id,av:u.auth_version},'cle-de-test-permissions');
async function call(u,method,path,body){const res=await fetch(base+'/api/rest-days'+path,{method,headers:{Authorization:'Bearer '+token(u),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
(async()=>{
 let r=await call(manager,'GET','/absences');assert.equal(r.status,200);assert(r.data.some(x=>x.id===a1));assert(!r.data.some(x=>x.id===a2));
 r=await call(cashier,'GET',`/absences?driverId=${d2.id}`);assert.equal(r.status,200);assert.deepEqual(r.data,[]);
 r=await call(admin,'GET','/absences');assert(r.data.some(x=>x.id===a1)&&r.data.some(x=>x.id===a2));
 r=await call(manager,'GET',`/rest-days?driverId=${d2.id}`);assert.deepEqual(r.data,[]);
 for(const [method,path,body] of [['POST','/absences',{driverId:d2.id,absenceDate:'2042-02-01',reason:'fictif'}],['POST',`/absences/${a2}/decide`,{decision:'accepte'}],['POST','/rest-days',{driverId:d2.id,restDate:'2042-02-01'}],['POST',`/rest-days/${r2}/decide`,{decision:'approuve'}],['PUT',`/rest-days/${r2}`,{justification:'fictif'}]])assert.equal((await call(manager,method,path,body)).status,403,path);
 assert.equal(db.prepare('SELECT status FROM absence_requests WHERE id=?').get(a2).status,'en_attente');assert.equal(db.prepare('SELECT status FROM driver_rest_days WHERE id=?').get(r2).status,'en_attente');
 console.log('✓ Absences et repos : unité filtrée, filtres et accès directs étrangers refusés ; administrateur conserve sa vue globale.');
 db.prepare('UPDATE users SET unit_id=NULL WHERE id=?').run(other.id);db.prepare('UPDATE drivers SET unit_id=NULL WHERE id=?').run(d2.id);
 for(const [method,path,body] of [['GET','/absences'],['GET','/rest-days'],['POST','/absences',{driverId:d2.id,absenceDate:'2042-03-01',reason:'fictif'}],['POST',`/absences/${a2}/decide`,{decision:'accepte'}],['POST','/rest-days',{driverId:d2.id,restDate:'2042-03-01'}],['POST',`/rest-days/${r2}/decide`,{decision:'approuve'}],['PUT',`/rest-days/${r2}`,{justification:'fictif'}]]){
   r=await call(other,method,path,body);if(method==='GET'){assert.equal(r.status,200);assert.deepEqual(r.data,[])}else assert.equal(r.status,403,path);
 }
 console.log('✓ Responsable et chauffeur sans unité : aucune lecture globale ni mutation, même lorsque les deux unités sont nulles.');
 // Deux décisions opposées émises en parallèle : la première gagne, la seconde
 // retourne un conflit et ne doit pas écraser la décision ou son auteur.
 let results=await Promise.all([
   call(manager,'POST',`/absences/${a1}/decide`,{decision:'accepte'}),
   call(admin,'POST',`/absences/${a1}/decide`,{decision:'refuse',rejectionReason:'motif fictif'})
 ]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 let winner=db.prepare('SELECT status,handled_by,rejection_reason FROM absence_requests WHERE id=?').get(a1);
 assert.equal((await call(admin,'POST',`/absences/${a1}/decide`,{decision:'accepte'})).status,409);
 assert.deepEqual(db.prepare('SELECT status,handled_by,rejection_reason FROM absence_requests WHERE id=?').get(a1),winner);
 results=await Promise.all([
   call(manager,'POST',`/rest-days/${r1}/decide`,{decision:'approuve'}),
   call(admin,'POST',`/rest-days/${r1}/decide`,{decision:'refuse',justification:'motif fictif'})
 ]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 winner=db.prepare('SELECT status,approved_by,justification FROM driver_rest_days WHERE id=?').get(r1);
 assert.equal((await call(admin,'POST',`/rest-days/${r1}/decide`,{decision:'approuve'})).status,409);
 assert.deepEqual(db.prepare('SELECT status,approved_by,justification FROM driver_rest_days WHERE id=?').get(r1),winner);
 console.log('✓ Décisions concurrentes contradictoires : une décision par demande, conflit 409 et historique préservé.');
 // La permission retirée est appliquée immédiatement aux sessions existantes.
 const upsert=db.prepare("INSERT INTO user_permission_overrides(user_id,permission_code,allowed,updated_by) VALUES(?,?,0,?) ON CONFLICT(user_id,permission_code) DO UPDATE SET allowed=0");
 upsert.run(manager.id,'drivers.update',admin.id);
 assert.equal((await call(manager,'POST','/absences',{driverId:d1.id,absenceDate:'2042-04-01',reason:'fictif'})).status,403);
 assert.equal((await call(manager,'POST',`/rest-days/${r1}/decide`,{decision:'approuve'})).status,403);
 upsert.run(manager.id,'drivers.view',admin.id);
 assert.equal((await call(manager,'GET','/absences')).status,403);assert.equal((await call(manager,'GET','/rest-days')).status,403);
 assert.equal((await call(admin,'GET','/absences')).status,200);
 console.log('✓ Retrait des permissions individuelles : lecture et écriture bloquées côté API sans attendre une nouvelle connexion.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
