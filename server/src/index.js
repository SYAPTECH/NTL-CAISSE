require('dotenv').config();
const config = require('./config');
const { getDb, runMigrations } = require('./db/database');
const { createApp, startSupervision } = require('./app');

runMigrations();
const db = getDb();

// Paramètres de base (injectés si absents).
const defaults = {
  global_daily_target: '0',
  daily_report_hour: '18',
  company_name: config.company,
  currency: config.currency,
};
const ins = db.prepare(`INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO NOTHING`);
for (const [k, v] of Object.entries(defaults)) ins.run(k, v);

const app = createApp();
app.listen(config.port, '0.0.0.0', () => {
  console.log(`${config.appName} — serveur API démarré sur le port ${config.port} (SYAPTECH)`);
  console.log(`Base de données : ${config.dbFile}`);
});

startSupervision();
