const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { getDb } = require('./db/database');
const { notFound, errorHandler } = require('./middleware/error');
const { audit, generateDailyCollections } = require('./services/businessRules');
const { runSupervisionJob, createAlert } = require('./services/alerts');

function createApp() {
  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  // Routes API
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/units', require('./routes/units'));
  app.use('/api/drivers', require('./routes/drivers'));
  app.use('/api/vehicles', require('./routes/vehicles'));
  app.use('/api/assignments', require('./routes/assignments'));
  app.use('/api/rest-days', require('./routes/restdays'));
  app.use('/api/targets', require('./routes/targets'));
  app.use('/api/payments', require('./routes/payments'));
  app.use('/api/cash', require('./routes/cash'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/reports', require('./routes/reports'));
  app.use('/api/alerts', require('./routes/alerts'));
  app.use('/api/settings', require('./routes/settings'));
  app.use('/api/audit', require('./routes/audit'));
  app.use('/api/backups', require('./routes/backups'));

  // Health
  app.get('/api/health', (req, res) => res.json({ ok: true, app: config.appName, developer: config.developer }));

  // Frontend statique (build de production du client React)
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get(/^(?!\/api).*/, (req, res, next) => {
      const indexFile = path.join(config.clientDist, 'index.html');
      if (fs.existsSync(indexFile)) return res.sendFile(indexFile);
      next();
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

// Supervision périodique : caisses non clôturées + retards + échéances du jour.
function startSupervision() {
  const tick = () => {
    try {
      const db = getDb();
      const today = new Date().toISOString().slice(0, 10);
      runSupervisionJob(db);
      // Génération automatique des échéances du jour au petit matin (si absentes).
      const count = db.prepare(`SELECT COUNT(*) AS c FROM daily_collections WHERE collection_date=?`).get(today).c;
      if (count === 0) generateDailyCollections(db, today);
      // Rapport journalier automatique à l'heure configurable.
      const hour = parseInt(db.prepare(`SELECT value FROM settings WHERE key='daily_report_hour'`).get()?.value || '18', 10);
      if (new Date().getHours() === hour && !db.prepare(
        `SELECT 1 FROM notifications WHERE type='rapport_journalier' AND created_at >= datetime('now','-10 minutes')`
      ).get()) {
        createAlert(db, {
          type: 'rapport_journalier',
          title: 'Rapport journalier automatique',
          message: `Rapport journalier généré automatiquement pour la date du ${today}. Consultez l'espace rapports.`,
          priority: 'normal',
        });
      }
    } catch (e) {
      console.error('[supervision]', e.message);
    }
  };
  tick();
  setInterval(tick, 60 * 1000);
}

module.exports = { createApp, startSupervision };
