'use strict';
// Exécuter uniquement sur la fixture artificielle explicitement marquée.
const assert=require('node:assert/strict'), DB=require('better-sqlite3'), jwt=require('jsonwebtoken'), Excel=require('exceljs');
const file=process.env.TEST_DB, base=process.env.TEST_BASE;
if(!/^\/tmp\/ntl-compta-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||'')||base!=='http://127.0.0.1:4467') throw Error('Fixture fictive requise');
const db=new DB(file);assert(db.prepare('SELECT id FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const user=n=>db.prepare('SELECT u.*,r.code role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE username=?').get(n);
const c=user('caissier1'),c2=user('caissier2'),f=user('financier'),driver=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(c.unit_id);
const t=u=>jwt.sign({sub:u.id,av:u.auth_version},'cle-de-test-permissions');
async function call(u,method,path,body){const r=await fetch(base+'/api'+path,{method,headers:{Authorization:'Bearer '+t(u),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
async function create(method='especes') {const r=await call(c,'POST','/payments',{driverId:driver.id,amount:1000,paymentMethod:method,paymentDate:'2044-04-04'});assert.equal(r.status,201,JSON.stringify(r));assert.equal((await call(f,'POST',`/payments/${r.data.id}/reject`,{reason:'Fictif'})).status,200);return r.data.id;}
const correct=(id,body,u=c)=>call(u,'PUT',`/payments/${id}/correct`,body);
(async()=>{
 const id=await create(); const p=db.prepare('SELECT * FROM payments WHERE id=?').get(id); const session=p.cash_session_id;
 assert.equal((await correct(id,{amount:1500})).status,400);
 assert.equal((await correct(id,{amount:1500,actualCollected:1500,adjustmentKind:'encaissement',adjustmentReason:'test'},c2)).status,403);
 assert.equal((await correct(id,{amount:1500,actualCollected:1500,adjustmentKind:'aucun'})).status,400);
 assert.equal((await correct(id,{amount:1500,actualCollected:1500,adjustmentKind:'encaissement'})).status,400);
 assert.equal((await correct(id,{amount:'1x',actualCollected:1500,adjustmentKind:'encaissement',adjustmentReason:'test'})).status,400);
 const body={amount:1500,actualCollected:1500,adjustmentKind:'encaissement',adjustmentReason:'Complément reçu'};
 const concurrent=await Promise.all([correct(id,body),correct(id,body)]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 assert.deepEqual(db.prepare('SELECT type,amount FROM cash_movements WHERE payment_id=? ORDER BY id').all(id),[{type:'encaissement',amount:1000},{type:'ajustement',amount:500}]);
 const id2=await create();assert.equal((await correct(id2,{amount:1200,actualCollected:1000,adjustmentKind:'aucun'})).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_movements WHERE payment_id=?').get(id2).n,1);
 assert.equal((await call(c,'POST',`/payments/${id2}/first-validation`,{})).status,200);
 let mismatch=await call(f,'POST',`/payments/${id2}/final-validation`,{});assert.equal(mismatch.status,409);assert.match(mismatch.data.error,/différent/);
 let x=await fetch(base+`/api/payments/${id2}/receipt?format=xlsx`,{headers:{Authorization:'Bearer '+t(c)}});assert.equal(x.status,200);const w=new Excel.Workbook();await w.xlsx.load(Buffer.from(await x.arrayBuffer()));const values=[];w.eachSheet(s=>s.eachRow(row=>row.eachCell(cell=>values.push(String(cell.value)))));assert(values.includes('Montant déclaré'));assert(values.includes('Mouvements enregistrés'));assert(values.some(v=>v.includes('1 200')));assert(values.some(v=>v.includes('1 000')));
 const id3=await create();assert.equal((await correct(id3,{amount:800,actualCollected:800,adjustmentKind:'remboursement',adjustmentReason:'Remboursement fictif'})).status,200);
 const id4=await create('wave');assert.equal((await correct(id4,{amount:1400,actualCollected:1400,adjustmentKind:'correction_saisie',adjustmentReason:'Erreur fictive'})).status,200);
 const id5=await create();
 const response=await call(c,'GET',`/cash/sessions/${session}`);assert.equal(response.status,200,JSON.stringify(response));assert.equal(response.data.movements.filter(m=>m.type==='ajustement').length,3);
 let r=await call(c,'POST',`/cash/sessions/${session}/close`,{countedCash:4300});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.closure.expectedCash,4300);assert.equal(r.data.closure.electronicTotal,1400);assert.equal(r.data.closure.difference,0);
 r=await correct(id5,{amount:1100,actualCollected:1100,adjustmentKind:'encaissement',adjustmentReason:'Tardif'});assert.equal(r.status,409);assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_movements WHERE payment_id=?').get(id5).n,1);
 r=await call(c,'GET',`/arret-caisse/${session}`);assert.equal(r.status,200,JSON.stringify(r));const method=Object.fromEntries(r.data.arret.byMethod.map(x=>[x.method,x.amount]));assert.equal(method.especes,4300);assert.equal(method.wave,1400);
 const audit=db.prepare("SELECT details FROM audit_logs WHERE action='correction_versement' AND entity_id=? ORDER BY id DESC LIMIT 1").get(id);assert.equal(JSON.parse(audit.details).adjustment,500);
 console.log('OK fixture : montant réel obligatoire ; autorisation ; nature/motif/montant ; concurrence ; écriture additive ; absence de mouvement si inchangé ; remboursement ; erreur de saisie et électronique ; clôture et arrêté cohérents ; caisse clôturée protégée ; audit.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
