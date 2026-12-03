'use strict';
// Uniquement une base artificielle marquée et un serveur local de test.
const assert=require('node:assert/strict'), Database=require('better-sqlite3');
const file=process.env.TEST_DB, base=process.env.TEST_BASE;
if(!/^\/tmp\/ntl-revocation-fictif-[a-zA-Z0-9]+\/base\.db$/.test(file||'') || base!=='http://127.0.0.1:4455') throw Error('Fixture et serveur de test requis');
const db=new Database(file,{readonly:true,fileMustExist:true});
assert(db.prepare('SELECT 1 FROM ntl_test_fictif_ne_jamais_restaurer_en_production').get());
const get=name=>db.prepare('SELECT * FROM users WHERE username=?').get(name);
async function call(method,path,body,token){const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,data:await res.json()};}
async function login(username,password){const r=await call('POST','/auth/login',{username,password});assert.equal(r.status,200,username);return r.data;}
async function blocked(sessions){for(const s of sessions){assert.equal((await call('GET','/auth/me',undefined,s.accessToken)).status,401);assert.equal((await call('POST','/auth/refresh',{refreshToken:s.refreshToken})).status,401);}}
(async()=>{
 const adminBefore=get('admin'), c=get('caissier1'), c2=get('caissier2'), dir=get('direction');
 const admin=await login('admin','Admin@ntl!2026');
 let a=await login('caissier1','Caisse@ntl!2026'),b=await login('caissier1','Caisse@ntl!2026');
 let r=await call('POST',`/users/${c.id}/reset-password`,{newPassword:'Temp-Fictif-298!'},admin.accessToken);assert.equal(r.status,200);await blocked([a,b]);
 let temp=await login('caissier1','Temp-Fictif-298!');
 assert.equal((await call('GET','/auth/me',undefined,temp.accessToken)).status,200);
 r=await call('GET','/drivers',undefined,temp.accessToken);assert.equal(r.status,403);assert.equal(r.data.code,'PASSWORD_CHANGE_REQUIRED');
 assert.equal((await call('POST','/auth/change-password',{currentPassword:'erreur',newPassword:'Final-Fictif-429!'},temp.accessToken)).status,400);
 r=await call('POST','/auth/change-password',{currentPassword:'Temp-Fictif-298!',newPassword:'Final-Fictif-429!'},temp.accessToken);assert.equal(r.status,200);assert.equal(r.data.reconnectRequired,true);await blocked([temp]);
 let fresh=await login('caissier1','Final-Fictif-429!');assert.equal((await call('GET','/drivers',undefined,fresh.accessToken)).status,200);
 console.log('✓ Réinitialisation, deux appareils révoqués, API directe bloquée, changement volontaire et reconnexion fictifs.');
 a=await login('caissier2','Caisse@ntl!2026');b=await login('caissier2','Caisse@ntl!2026');
 assert.equal((await call('PUT',`/users/${c2.id}`,{isActive:false},admin.accessToken)).status,200);
 assert.equal((await call('PUT',`/users/${c2.id}`,{isActive:true},admin.accessToken)).status,200);
 await blocked([a,b]);fresh=await login('caissier2','Caisse@ntl!2026');
 assert.equal((await call('PUT',`/users/${c2.id}`,{password:'Autre-Fictif-954!'},admin.accessToken)).status,200);await blocked([fresh]);
 assert.equal((await login('caissier2','Autre-Fictif-954!')).user.id,c2.id);
 console.log('✓ Désactivation/réactivation et autre voie de changement de mot de passe : anciennes sessions invalidées.');
 const ds=await login('direction','Direction@ntl!2026');
 assert.equal((await call('POST',`/users/${dir.id}/reset-password`,{newPassword:'Direction-Fictif-961!'},admin.accessToken)).status,200);await blocked([ds]);
 const dr=await login('direction','Direction-Fictif-961!');
 assert.equal((await call('POST','/admin/montants/resynchroniser',{},dr.accessToken)).status,403);
 console.log('✓ Chemin spécial de resynchronisation interdit à une session à mot de passe temporaire.');
 assert.equal((await call('POST',`/users/${adminBefore.id}/reset-password`,{newPassword:'Interdit-Fictif-119!'},admin.accessToken)).status,403);
 assert.equal((await call('PUT',`/users/${adminBefore.id}`,{isActive:false},admin.accessToken)).status,403);
 const adminAfter=get('admin');assert.equal(adminAfter.id,adminBefore.id);assert.equal(adminAfter.password_hash,adminBefore.password_hash);assert.equal(adminAfter.auth_version,adminBefore.auth_version);
 assert.equal((await call('GET','/auth/me',undefined,admin.accessToken)).status,200);
 console.log('✓ Compte administrateur principal inchangé et session maintenue. Base et comptes fictifs seulement.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.close());
