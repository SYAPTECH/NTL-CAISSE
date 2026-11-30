#!/usr/bin/env node
/**
 * NTL GESTION CAISSE — Script de sauvegarde de la base SQLite
 * Génère un dump SQL complet (fichier .sql) d'une base NTL.
 *
 * Usage :
 *   node scripts/db-dump.js                     # dump de la base de production (data/ntl-caisse.db)
 *   DB_FILE=./data/ntl-caisse.test.db node scripts/db-dump.js   # base de test
 *   OUT=./data/backups/dump-2026-11-28.sql node scripts/db-dump.js
 */
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const config = require('../server/src/config');

const dbFile = process.env.DB_FILE || config.dbFile;
const outFile = process.env.OUT || path.join(path.dirname(dbFile), 'backups', `dump-${new Date().toISOString().slice(0, 10)}.sql`);

if (!fs.existsSync(dbFile)) {
  console.error('Base introuvable :', dbFile);
  process.exit(1);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });

const db = new Database(dbFile, { readonly: true });
const tables = db.prepare(
  `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'schema_migrations' ORDER BY name`
).all().map((r) => r.name);

const header = [
  '-- ============================================================',
  '-- NTL GESTION CAISSE — Dump SQL complet de la base',
  `-- Base    : ${dbFile}`,
  `-- Généré  : ${new Date().toISOString()}`,
  '-- Développeur : SYAPTECH',
  '-- ============================================================',
  'PRAGMA foreign_keys = OFF;',
  'BEGIN TRANSACTION;',
  '',
];

let count = 0;
for (const table of tables) {
  const rows = db.prepare(`SELECT * FROM "${table}"`).all();
  if (!rows.length) continue;
  const cols = Object.keys(rows[0]).map((c) => `"${c}"`).join(', ');
  const values = rows.map((r) => {
    return '(' + Object.keys(r).map((c) => {
      const v = r[c];
      if (v === null) return 'NULL';
      if (typeof v === 'number') return String(v);
      if (typeof v === 'boolean') return v ? '1' : '0';
      return "'" + String(v).replace(/'/g, "''") + "'";
    }).join(', ') + ')';
  }).join(',\n');
  header.push(`-- ----- Table : ${table} (${rows.length} lignes) -----`);
  header.push(`INSERT INTO "${table}" (${cols}) VALUES\n${values};`);
  header.push('');
  count += rows.length;
}
header.push('COMMIT;');

fs.writeFileSync(outFile, header.join('\n'), 'utf8');
console.log(`✅ Sauvegarde générée : ${outFile}`);
console.log(`   ${tables.length} tables | ${count} lignes | ${(fs.statSync(outFile).size / 1024).toFixed(1)} KB`);
db.close();
