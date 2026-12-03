'use strict';
const assert=require('node:assert/strict'),DB=require('better-sqlite3'),jwt=require('jsonwebtoken'),{chromium}=require('playwright');
const file=process.env.TEST_DB;if(!/^\/tmp\/ntl-compta-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||''))throw Error('Fixture fictive requise');
const db=new DB(file);assert(db.prepare('SELECT id FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const user=n=>db.prepare('SELECT u.*,r.code role_code FROM users u JOIN roles r ON r.id=u.role_id WHERE username=?').get(n);
const c=user('caissier1'),f=user('financier'),driver=db.prepare('SELECT * FROM drivers WHERE unit_id=? LIMIT 1').get(c.unit_id);
const token=u=>jwt.sign({sub:u.id,av:u.auth_version},'cle-de-test-permissions');
const base='http://127.0.0.1:4467';
async function call(u,method,path,body){const r=await fetch(base+'/api'+path,{method,headers:{Authorization:'Bearer '+token(u),'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();assert(r.ok,JSON.stringify(data));return data;}
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});try{
 for(const [label,width] of [['ordinateur',1280],['mobile émulé',390]]){
   const payment=await call(c,'POST','/payments',{driverId:driver.id,amount:1000,paymentMethod:'especes',paymentDate:new Date().toISOString().slice(0,10),note:'Note initiale fictive'});
   await call(f,'POST',`/payments/${payment.id}/reject`,{reason:'Test fictif interface'});
   const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500});await ctx.addInitScript(t=>localStorage.setItem('ntl_access',t),token(c));const page=await ctx.newPage();page.setDefaultTimeout(15000);
   await page.goto(base+'/payments');const row=page.locator('tbody tr').filter({hasText:payment.receiptNumber});await row.getByRole('button',{name:'Corriger'}).click();
   const modal=page.locator('.modal');await modal.getByText('Montant des mouvements déjà enregistrés', {exact:false}).waitFor();
   await modal.getByRole('button',{name:'Enregistrer la correction'}).click();await modal.getByRole('alert').getByText('Indiquez le montant réellement encaissé', {exact:false}).waitFor();
   await modal.getByLabel('Montant déclaré corrigé (FCFA)').fill('1500');await modal.getByLabel('Montant total réellement encaissé (FCFA)').fill('1500');await modal.getByLabel('Nature de l’ajustement').selectOption('encaissement');
   await modal.getByRole('button',{name:'Enregistrer la correction'}).click();await modal.getByRole('alert').getByText('Motif de l’ajustement obligatoire', {exact:false}).waitFor();
   await modal.getByLabel('Motif de l’ajustement (obligatoire si changement de caisse)').fill('Complément interface fictif');await modal.getByRole('button',{name:'Enregistrer la correction'}).click();
   await page.getByText('Correction enregistrée', {exact:false}).waitFor();
   const p=db.prepare('SELECT amount,status,note FROM payments WHERE id=?').get(payment.id);assert.equal(p.amount,1500);assert.equal(p.status,'enregistre');assert.equal(p.note,'Note initiale fictive');
   await page.goto(base+'/cash');await page.getByText('Mouvements de caisse').waitFor();await page.getByText('[encaissement] Complément interface fictif').first().waitFor();
   console.log('✓ '+label+' : formulaire, erreurs visibles, montant encaissé explicite, mouvement et motif visibles en caisse.');await ctx.close();
 }
}finally{await browser.close();db.close();}})().catch(e=>{console.error(e);process.exitCode=1});
