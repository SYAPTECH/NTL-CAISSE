'use strict';
const assert=require('node:assert/strict'),DB=require('better-sqlite3'),jwt=require('jsonwebtoken'),{chromium}=require('playwright');
const file=process.env.TEST_DB;
if(!/^\/tmp\/ntl-vehicule-delegation-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||''))throw Error('Fixture fictive requise');
const db=new DB(file,{readonly:true,fileMustExist:true});assert(db.prepare('SELECT 1 FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const c=db.prepare("SELECT * FROM users WHERE username='caissier1'").get(),p=db.prepare("SELECT * FROM payments WHERE payment_ref='UI-FICTIF-P1'").get();
const driver=db.prepare('SELECT * FROM drivers WHERE id=?').get(p.driver_id),vehicle=db.prepare('SELECT * FROM vehicles WHERE id=?').get(p.vehicle_id);
const tok=jwt.sign({sub:c.id,av:c.auth_version},'cle-de-test-permissions');
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try { for(const [label,width] of [['ordinateur',1280],['mobile émulé',390]]) {
   const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500});await ctx.addInitScript(t=>localStorage.setItem('ntl_access',t),tok);const page=await ctx.newPage();page.setDefaultTimeout(10000);
   for(const [path,text] of [['/drivers',driver.matricule],['/vehicles',vehicle.registration]]) {
     await page.goto('http://127.0.0.1:4458'+path);
     const row=page.locator('tbody tr').filter({hasText:text});await row.getByRole('button',{name:'Historique'}).click();
     const modal=page.locator('.modal');await modal.getByText('UI-FICTIF-RECU-1').waitFor();assert.equal(await modal.getByText('UI-FICTIF-RECU-2').count(),0);await modal.getByRole('button',{name:'×'}).click();
   }
   await page.goto('http://127.0.0.1:4458/vehicles');await page.getByRole('button',{name:'+ Ajouter'}).click();
   let modal=page.locator('.modal');await modal.getByLabel('Immatriculation').fill('UI-FICTIF-'+width);await modal.getByLabel('Marque (saisie libre)').fill('TEST');await modal.getByLabel('Modèle (saisie libre)').fill('UI');
   assert(await modal.getByLabel('Recette journalière (FCFA)').getAttribute('readonly')!==null);await modal.getByRole('button',{name:'Enregistrer'}).click();
   await page.getByText('Véhicule enregistré').waitFor();await page.getByText('UI-FICTIF-'+width).waitFor();
   const created=db.prepare('SELECT unit_id,daily_target_amount FROM vehicles WHERE registration=?').get('UI-FICTIF-'+width);assert.equal(created.unit_id,c.unit_id);assert.equal(created.daily_target_amount,30000);
   console.log('✓ '+label+' : historiques réels chargés et filtrés, création déléguée dans son unité avec montant officiel.');await ctx.close();
 }} finally {await browser.close();db.close();}
})().catch(e=>{console.error(e);db.close();process.exitCode=1});
