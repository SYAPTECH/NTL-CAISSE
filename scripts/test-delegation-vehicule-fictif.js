'use strict';
const assert=require('node:assert/strict'),DB=require('better-sqlite3'),jwt=require('jsonwebtoken');
const file=process.env.TEST_DB,base=process.env.TEST_BASE;
if(!/^\/tmp\/ntl-vehicule-delegation-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||'')||base!=='http://127.0.0.1:4458')throw Error('Fixture isolée requise');
const db=new DB(file);assert(db.prepare('SELECT 1 FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const user=n=>db.prepare('select u.*,r.code role_code from users u join roles r on r.id=u.role_id where username=?').get(n);
const a=user('admin'),c1=user('caissier1'),c2=user('caissier2'),pdg=user('pdg');const token=u=>jwt.sign({sub:u.id,av:u.auth_version},'cle-de-test-permissions');
async function call(u,method,path,body){const r=await fetch(base+'/api'+path,{method,headers:{Authorization:'Bearer '+token(u),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
async function grant(u,val){let p=await call(a,'GET',`/users/${u.id}/permissions`);assert.equal(p.status,200);let r=await call(a,'PUT',`/users/${u.id}/permissions`,{expectedRevision:p.data.revision,permissions:{'vehicles.create':val}});assert.equal(r.status,200);}
(async()=>{
 let current=await call(a,'GET','/admin/montants');let r=await call(a,'PUT','/admin/montants',{amount:30000,expectedVersion:current.data.version});assert.equal(r.status,200);
 const form={registration:'XX-FICTIF-101',brand:'TEST',model:'AUTOMOBILE',type:'camion',transmission:'manuelle'};
 assert.equal((await call(c1,'POST','/vehicles',form)).status,403);await grant(c1,true);
 assert.equal((await call(c2,'POST','/vehicles',form)).status,403);
 assert.equal((await call(c1,'POST','/vehicles',{...form,unitId:c2.unit_id})).status,403);
 assert.equal((await call(c1,'POST','/vehicles',{...form,dailyTargetAmount:41000})).status,403);
 r=await call(c1,'POST','/vehicles',{...form,dailyTargetAmount:30000});assert.equal(r.status,201,JSON.stringify(r.data));
 const made=db.prepare('SELECT * FROM vehicles WHERE id=?').get(r.data.id);assert.equal(made.unit_id,c1.unit_id);assert.equal(made.daily_target_amount,30000);
 const n=db.prepare('select count(*) n from vehicles').get().n;
 assert.equal((await call(c1,'POST','/vehicles',{...form,vehicleIdentifier:made.vehicle_identifier})).status,409);assert.equal(db.prepare('select count(*) n from vehicles').get().n,n);
 console.log('✓ Délégation individuelle : création dans sa seule unité au montant officiel ; autre caissier, unité et montant interdits.');
 console.log('✓ Identifiant/immatriculation déjà utilisés : aucune fiche véhicule partielle.');
 await grant(c1,false);assert.equal((await call(c1,'POST','/vehicles',{...form,registration:'XX-FICTIF-102'})).status,403);await grant(c1,true);
 db.prepare('UPDATE users SET unit_id=NULL WHERE id=?').run(c1.id);assert.equal((await call(c1,'POST','/vehicles',{...form,registration:'XX-FICTIF-103'})).status,403);db.prepare('UPDATE users SET unit_id=? WHERE id=?').run(c1.unit_id,c1.id);
 await grant(pdg,true);assert.equal((await call(pdg,'POST','/vehicles',{...form,registration:'XX-FICTIF-104'})).status,403);
 assert.equal((await call(c1,'PUT',`/vehicles/${made.id}`,{brand:'Interdit'})).status,403);
 console.log('✓ Retrait immédiat, compte sans unité, PDG en lecture seule et modification non accordée refusés.');
 // Données pour l'essai interface : deux caissiers de la même unité et deux reçus distincts.
 db.prepare('UPDATE users SET unit_id=? WHERE id=?').run(c1.unit_id,c2.id);
 const driver=db.prepare('SELECT id FROM drivers WHERE unit_id=? LIMIT 1').get(c1.unit_id);
 const ins=db.prepare("INSERT INTO payments(payment_ref,receipt_number,payment_date,payment_time,driver_id,vehicle_id,unit_id,amount,payment_method,cashier_id,status) VALUES(?,?,?,'10:00',?,?,?,?, 'especes',?,'enregistre')");
 ins.run('UI-FICTIF-P1','UI-FICTIF-RECU-1','2040-01-01',driver.id,made.id,c1.unit_id,111,c1.id);
 ins.run('UI-FICTIF-P2','UI-FICTIF-RECU-2','2040-01-01',driver.id,made.id,c1.unit_id,222,c2.id);
 console.log('Fixture UI préparée ; aucun réseau externe et aucune donnée réelle.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
