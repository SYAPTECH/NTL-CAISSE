'use strict';
// Données strictement fictives, répertoire neuf ; ne vise jamais la production.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Database = require('better-sqlite3');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ntl-backup-fictif-'));
process.env.BACKUP_DIR = path.join(temp, 'backups');
const {createBackup, listBackups, restoreBackup} = require('../server/src/services/backup');
const {runBackupWithSync} = require('../server/src/services/backupSync');
const db = new Database(path.join(temp, 'fictif.db'));
db.pragma('journal_mode = WAL');
db.exec('CREATE TABLE ntl_test_fictif_ne_jamais_restaurer_en_production(id INTEGER PRIMARY KEY); CREATE TABLE p(id INTEGER PRIMARY KEY, a INTEGER, b INTEGER); INSERT INTO p VALUES(1,0,0)');
const write = db.prepare('UPDATE p SET a=?, b=? WHERE id=1');
(async () => {
  for (let i=1;i<=5;i++) {
    write.run(i,i);
    const {dbBackup} = await createBackup(db);
    const copy = new Database(dbBackup,{readonly:true,fileMustExist:true});
    assert.deepStrictEqual(copy.prepare('SELECT a,b FROM p').get(),{a:i,b:i});
    assert.strictEqual(copy.pragma('integrity_check',{simple:true}),'ok');
    copy.close();
  }
  // Écritures commises pendant un snapshot, sur une seconde connexion.
  db.exec("CREATE TABLE volume(x TEXT); WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<2000) INSERT INTO volume SELECT printf('%01000d',i) FROM n");
  const writer = new Database(path.join(temp,'fictif.db'));
  let running=true, writes=0;
  const churn = () => { if (!running || writes >= 30) return; ++writes; writer.prepare('UPDATE p SET a=?, b=? WHERE id=1').run(100+writes,100+writes); setImmediate(churn); };
  setImmediate(churn);
  const changing = await createBackup(db);
  running=false; writer.close();
  assert(writes>0,'Aucune écriture simultanée constatée');
  const during = new Database(changing.dbBackup,{readonly:true,fileMustExist:true});
  const row = during.prepare('SELECT a,b FROM p').get();
  assert.strictEqual(row.a,row.b);
  assert.strictEqual(during.pragma('integrity_check',{simple:true}),'ok');
  during.close();
  // Créations simultanées : noms distincts, sauvegardes jamais écrasées.
  const concurrent = await Promise.all(Array.from({length:32},()=>createBackup(db)));
  assert.strictEqual(new Set(concurrent.map(x=>x.dbBackup)).size,32);
  assert.strictEqual(listBackups().length,38);
  assert.throws(()=>restoreBackup('quelconque.db',db),/désactivée/);
  await assert.rejects(runBackupWithSync(db),/désactivée/);
  const after = db.prepare('SELECT a,b FROM p').get();
  assert.deepStrictEqual(after,{a:100+writes,b:100+writes});
  assert.strictEqual(listBackups().length,38);
  // Simulation déterministe d'un backup sans progrès pour vérifier le délai
  // et la suppression du seul fichier temporaire créé par notre test.
  const stalled = {backup: async (file,opts) => {
    fs.writeFileSync(file,'incomplet');
    await new Promise(resolve => setTimeout(resolve,10));
    opts.progress();
  }};
  await assert.rejects(createBackup(stalled,{timeoutMs:1}),/Délai de snapshot dépassé/);
  assert.strictEqual(listBackups().length,38);
  assert(!fs.readdirSync(process.env.BACKUP_DIR).some(n=>n.endsWith('.partial')));
  console.log(`OK: 5 snapshots WAL, snapshot intègre avec ${writes} écritures concurrentes, 32 créations parallèles distinctes, 38 copies préservées, délai simulé refusé proprement, restauration à chaud et sync historique refusées ; données fictives.`);
})().catch(e=>{console.error(e); process.exitCode=1;}).finally(()=>db.close());
