'use strict';
// Exclusivement une base de test neuve et un serveur local.
const assert=require('node:assert/strict'), DB=require('better-sqlite3'), jwt=require('jsonwebtoken');
const file=process.env.TEST_DB,base=process.env.TEST_BASE;
if(!/^\/tmp\/ntl-details-perimetre-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||'')||base!=='http://127.0.0.1:4457')throw Error('Base et serveur fictifs requis');
const db=new DB(file);assert(db.prepare('SELECT 1 FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const user=n=>db.prepare('SELECT u.*,r.code AS role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE username=?').get(n);
const admin=user('admin'),c1=user('caissier1'),old2=user('caissier2'),m1=user('resp1'),m2=user('resp2');
db.prepare('UPDATE users SET unit_id=? WHERE id=?').run(c1.unit_id,old2.id);const c2=user('caissier2');
db.prepare("INSERT INTO users(username,password_hash,full_name,role_id,unit_id) VALUES('caisse3_fictive',?,'Caissier fictif',?,?)").run(c1.password_hash,c1.role_id,old2.unit_id);const c3=user('caisse3_fictive');
const d1=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(c1.unit_id),d2=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(old2.unit_id);
const v1=db.prepare('SELECT * FROM vehicles WHERE unit_id=? LIMIT 1').get(c1.unit_id),v2=db.prepare('SELECT * FROM vehicles WHERE unit_id=? LIMIT 1').get(old2.unit_id);assert(d1&&d2&&v1&&v2);
const insert=db.prepare("INSERT INTO payments(payment_ref,receipt_number,payment_date,payment_time,driver_id,vehicle_id,unit_id,amount,payment_method,cashier_id,status) VALUES(?,?,?,'10:00',?,?,?,?, 'especes',?,'enregistre')");
const p1=insert.run('FICTIF-P1','FICTIF-RECU-1','2040-01-01',d1.id,v1.id,c1.unit_id,100,c1.id).lastInsertRowid;
const p2=insert.run('FICTIF-P2','FICTIF-RECU-2','2040-01-01',d1.id,v1.id,c1.unit_id,200,c2.id).lastInsertRowid;
const p3=insert.run('FICTIF-P3','FICTIF-RECU-3','2040-01-01',d1.id,v1.id,old2.unit_id,300,c3.id).lastInsertRowid;
const p4=insert.run('FICTIF-P4','FICTIF-RECU-4','2040-01-01',d1.id,v1.id,old2.unit_id,400,c1.id).lastInsertRowid;
// Affectations historiques fictives, liées à des objets désormais hors unité.
const add=db.prepare("INSERT INTO vehicle_assignments(vehicle_id,driver_id,start_at,end_at,done_by,note) VALUES(?,?,'2030-01-01','2030-01-02',?,'HISTORIQUE FICTIF')");
const va=add.run(v2.id,d1.id,admin.id).lastInsertRowid,da=add.run(v1.id,d2.id,admin.id).lastInsertRowid;
const token=u=>jwt.sign({sub:u.id,av:u.auth_version},'cle-de-test-permissions');
async function call(u,method,path,body){const res=await fetch(base+'/api'+path,{method,headers:{Authorization:'Bearer '+token(u),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
const ids=rows=>new Set(rows.map(x=>x.id));
(async()=>{
 for(const path of [`/drivers/${d1.id}`,`/vehicles/${v1.id}`]){
   let r=await call(c1,'GET',path);assert.equal(r.status,200);assert.deepEqual(ids(r.data.payments),new Set([p1,p4]));
   r=await call(c2,'GET',path);assert.equal(r.status,200);assert.deepEqual(ids(r.data.payments),new Set([p2]));
   r=await call(m1,'GET',path);assert.equal(r.status,200);assert.deepEqual(ids(r.data.payments),new Set([p1,p2]));
   r=await call(admin,'GET',path);assert.equal(r.status,200);assert.deepEqual(ids(r.data.payments),new Set([p1,p2,p3,p4]));
 }
 console.log('✓ Fiches chauffeur et véhicule : paiements isolés par caissier ou par unité, exception du caissier préservée, administrateur global.');
 for(const [path,id] of [[`/drivers/${d1.id}`,va],[`/vehicles/${v1.id}`,da]]){
   const own=await call(c1,'GET',path), manager=await call(m1,'GET',path), full=await call(admin,'GET',path);
   assert(!ids(own.data.assignments).has(id));assert(!ids(manager.data.assignments).has(id));assert(ids(full.data.assignments).has(id));
 }
 assert.equal((await call(c1,'GET',`/drivers/${d2.id}`)).status,403);assert.equal((await call(c1,'GET',`/vehicles/${v2.id}`)).status,403);
 db.prepare('UPDATE users SET unit_id=NULL WHERE id=?').run(m2.id);
 assert.equal((await call(m2,'GET',`/drivers/${d1.id}`)).status,403);assert.equal((await call(m2,'GET',`/vehicles/${v1.id}`)).status,403);
 console.log('✓ Historique d’affectations hors unité masqué ; accès direct étranger et utilisateur sans unité refusés.');
 let panel=await call(admin,'GET',`/users/${c1.id}/permissions`);assert.equal(panel.status,200);
 let r=await call(admin,'PUT',`/users/${c1.id}/permissions`,{expectedRevision:panel.data.revision,permissions:{'payments.view':false}});assert.equal(r.status,200);
 assert.equal((await call(c1,'GET',`/drivers/${d1.id}`)).status,403);assert.equal((await call(c1,'GET',`/vehicles/${v1.id}`)).status,403);
 console.log('✓ Retrait individuel de payments.view : détails interdits immédiatement sur le jeton existant.');
 console.log('Données fictives uniquement ; les affectations historiques hors unité sont volontairement masquées aux profils restreints.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
