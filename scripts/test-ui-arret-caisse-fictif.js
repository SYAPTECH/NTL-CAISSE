'use strict';
const assert=require('node:assert/strict'),DB=require('better-sqlite3'),jwt=require('jsonwebtoken'),{chromium}=require('playwright');
const file=process.env.TEST_DB;if(!/^\/tmp\/ntl-compta-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||''))throw Error('Fixture fictive requise');
const db=new DB(file,{readonly:true,fileMustExist:true});assert(db.prepare('SELECT id FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const c=db.prepare("SELECT * FROM users WHERE username='caissier1'").get(),tok=jwt.sign({sub:c.id,av:c.auth_version},'cle-de-test-permissions');
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});try{
 for(const [label,width] of [['ordinateur',1280],['mobile émulé',390]]){
  const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500,acceptDownloads:true});await ctx.addInitScript(t=>localStorage.setItem('ntl_access',t),tok);const page=await ctx.newPage();page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:4467/arret-caisse');await page.getByText('Charges actuelles (non figées)').waitFor();
  for(const [label,ext] of [['PDF','pdf'],['Excel','xlsx']]) {const wait=page.waitForEvent('download');await page.getByRole('button',{name:label,exact:true}).click();const download=await wait;assert(download.suggestedFilename().endsWith('.'+ext));assert.equal(await download.failure(),null);}
  console.log('✓ '+label+' : arrêt de caisse consulté et PDF/Excel téléchargés avec authentification.');await ctx.close();
 }
}finally{await browser.close();db.close();}})().catch(e=>{console.error(e);process.exitCode=1});
