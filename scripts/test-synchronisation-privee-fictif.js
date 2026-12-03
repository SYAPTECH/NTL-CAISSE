#!/usr/bin/env node
'use strict';
// Tests locaux uniquement : transport simulé, base fictive, aucune requête réseau.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { sync, validateProductionCopy, REPO, SOURCE } = require('./github-private-backup-sync');
const { blobHash } = require('./restore-from-github');
const fixture = process.env.NTL_TEST_FIXTURE || '';
if (!/^\/tmp\/ntl-regression-session-fictif-[a-zA-Z0-9]+\/base\.db$/.test(fixture)) throw Error('Fixture fictive isolée obligatoire');
const markerDb = new Database(fixture,{readonly:true,fileMustExist:true});
try { assert(markerDb.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ntl_test_fictif_ne_jamais_restaurer_en_production'").get()); } finally { markerDb.close(); }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ntl-test-private-write-'));
const source = path.join(temp, 'synthetic-only.db');
fs.copyFileSync(fixture, source);
const db = new Database(source); db.exec('DROP TABLE ntl_test_fictif_ne_jamais_restaurer_en_production'); db.pragma('wal_checkpoint(TRUNCATE)'); db.close();
const bytes = fs.readFileSync(source);
const J = o => Buffer.from(JSON.stringify(o));
const auth = { token:'FAKE_WRITE_TOKEN', username:'fake-admin', password:'fake-password' };
function simulation(mode='ok') {
  const calls=[]; let readCount=0, privateChecks=0;
  return {calls, transport: async (url, opts={}) => {
    calls.push({url,method:opts.method||'GET'});
    if (url===`https://api.github.com/repos/${REPO}`) {
      privateChecks++; const isPrivate=mode!=='public' && !(mode==='changed-private' && privateChecks===2);
      return {status:200,body:J({private:isPrivate,full_name:REPO})};
    }
    if (url===`${SOURCE}/api/auth/login`) return {status:200,body:J({accessToken:'FAKE_APP_TOKEN'})};
    if (url===`${SOURCE}/api/health`) return {status:200,body:J(mode==='new-full'?{backupRotation:'regular-only-v1'}:mode==='new-full-v2'?{backupRotation:'no-auto-delete-v2'}:{})};
    if (url===`${SOURCE}/api/backups` && opts.method!=='POST') return {status:200,body:J(['full','new-full','new-full-v2'].includes(mode)?Array(25).fill({name:'synthetic.db'}):[])};
    if (url===`${SOURCE}/api/backups` && opts.method==='POST') return {status:201,body:J({file:'/tmp/ntl-caisse-2020-01-01T00-00-00-000Z.db'})};
    if (url.startsWith(`${SOURCE}/api/backups/`)) return {status:200,body:mode==='corrupt'?Buffer.from('invalide'):bytes};
    if (url.includes('/contents/backups/')) {
      if(opts.method==='PUT') {
        const obj=JSON.parse(opts.body); assert.equal(obj.branch,'main');assert(url.includes('/backups/daily/2020/01/01/'));assert.deepEqual(Buffer.from(obj.content,'base64'),bytes);
        return {status:201,body:J({content:{sha:blobHash(bytes)}})};
      }
      readCount++;
      if (readCount===1) return {status:mode==='collision'?200:404,body:J({})};
      return {status:200,body:mode==='different'?Buffer.from('incorrect'):bytes};
    }
    throw Error('Requête inattendue : '+url);
  }};
}
(async()=>{
  assert.throws(()=>validateProductionCopy(fs.readFileSync(fixture)),/fictive/);
  validateProductionCopy(bytes);
  const success=simulation();const result=await sync({...auth,transport:success.transport});assert.equal(result.size,bytes.length);assert.equal(success.calls.filter(x=>x.method==='PUT').length,1);assert(!success.calls.some(x=>x.method==='DELETE'));console.log('✓ sauvegarde fictive isolée : dépôt privé, contrôle SQLite, envoi simulé et relecture identique');
  const afterUpgrade=simulation('new-full'); await sync({...auth,transport:afterUpgrade.transport}); assert(afterUpgrade.calls.some(x=>x.method==='PUT')); console.log('✓ marqueur historique reconnu après 25 fichiers locaux');
  const noDeletion=simulation('new-full-v2'); await sync({...auth,transport:noDeletion.transport}); assert(noDeletion.calls.some(x=>x.method==='PUT')); console.log('✓ nouveau marqueur sans suppression reconnu après 25 fichiers locaux');
  for(const [mode,pattern] of [['public',/non privée/],['changed-private',/non privée/],['full',/trop plein/],['collision',/non écrasée/],['corrupt',/SQLite|file is not a database|database/],['different',/différente/]]) {
    const s=simulation(mode);await assert.rejects(sync({...auth,transport:s.transport}),pattern);if(mode!=='different')assert(!s.calls.some(x=>x.method==='PUT'));if(mode==='public')assert(!s.calls.some(x=>x.url.startsWith(SOURCE)));if(mode==='full')assert(!s.calls.some(x=>x.url===`${SOURCE}/api/backups`&&x.method==='POST'));console.log('✓ rejet sécurisé : '+mode);
  }
  await assert.rejects(sync({...auth,token:''}),/requis/);console.log('✓ jeton absent refusé et aucun réseau réel utilisé');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
