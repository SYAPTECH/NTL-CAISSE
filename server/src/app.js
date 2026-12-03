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
const { blockReadOnly } = require('./middleware/auth');

// Horodatage d'allumage du processus (fixé une fois au chargement du module).
// Exposé via /api/health pour permettre le calcul du temps de disponibilité
// (uptime) du serveur. Additif : aucun champ existant n'est modifié.
const SERVICE_STARTED_AT = new Date().toISOString();

// Chaque routeur applique blockReadOnly immédiatement après authenticate.
function securedRouter(path) { return require(path); }

function createApp() {
  const app = express();
  // Le service est derrière un reverse proxy (Render). Activer le trust proxy
  // permet à express-rate-limit d'identifier les utilisateurs par leur IP réelle
  // (X-Forwarded-For) plutôt que par l'IP du proxy — garantie essentielle pour
  // un usage multi-utilisateurs simultanés depuis plusieurs appareils.
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  // Routes API
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', securedRouter('./routes/users'));
  app.use('/api/units', securedRouter('./routes/units'));
  app.use('/api/drivers', securedRouter('./routes/drivers'));
  app.use('/api/vehicles', securedRouter('./routes/vehicles'));
  app.use('/api/assignments', securedRouter('./routes/assignments'));
  app.use('/api/rest-days', securedRouter('./routes/restdays'));
  app.use('/api/targets', securedRouter('./routes/targets'));
  app.use('/api/payments', securedRouter('./routes/payments'));
  app.use('/api/charges', securedRouter('./routes/charges'));
  app.use('/api/exceptions', securedRouter('./routes/exceptions'));
  app.use('/api/arret-caisse', securedRouter('./routes/arretCaisse'));
  app.use('/api/marques', securedRouter('./routes/marques'));
  app.use('/api/cash', securedRouter('./routes/cash'));
  app.use('/api/dashboard', securedRouter('./routes/dashboard'));
  app.use('/api/reports', securedRouter('./routes/reports'));
  app.use('/api/alerts', securedRouter('./routes/alerts'));
  app.use('/api/settings', securedRouter('./routes/settings'));
  app.use('/api/audit', securedRouter('./routes/audit'));
  app.use('/api/backups', securedRouter('./routes/backups'));
  app.use('/api/documents', securedRouter('./routes/documents'));
  // Gestion centralisée des identifiants, remplacements et montants de versement.
  app.use('/api/admin', securedRouter('./routes/admin'));

  // Health — champs additifs `startedAt` et `uptime` pour le suivi de disponibilité.
  app.get('/api/health', (req, res) => res.json({
    ok: true,
    app: config.appName,
    developer: config.developer,
    version: '1.1.0',
    backupRotation: 'no-auto-delete-v2',
    startedAt: SERVICE_STARTED_AT,
    uptimeSeconds: Math.floor(process.uptime()),
  }));

  // Indicateur explicite uniquement pour une démonstration volontairement isolée.
  // Ne modifie pas l'interface en production lorsque ISOLATED_DEMO n'est pas activé.
  if (process.env.ISOLATED_DEMO === '1' && fs.existsSync(config.clientDist)) {
    app.get(/^(?!\/api(?:\/|$)).*/, (req, res, next) => {
      if (path.extname(req.path) || !req.accepts('html')) return next();
      const index = path.join(config.clientDist, 'index.html');
      if (!fs.existsSync(index)) return next();
      const badge = '<div role="status" style="position:fixed;right:8px;bottom:8px;z-index:2147483647;background:#8a2d00;color:white;padding:6px 10px;border-radius:6px;font:700 12px system-ui;box-shadow:0 2px 6px #0005;pointer-events:none">DÉMONSTRATION — DONNÉES FICTIVES</div>';
      const html = fs.readFileSync(index, 'utf8').replace('</body>', badge + '</body>');
      res.set('Cache-Control', 'no-store');
      res.type('html').send(html);
    });
  }

  // Frontend statique (build de production du client React)
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, {
      setHeaders(res, filePath) {
        if (!filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        }
      },
    }));
    app.get(/^(?!\/api).*/, (req, res, next) => {
      const indexFile = path.join(config.clientDist, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        return res.sendFile(indexFile);
      }
      next();
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

// Supervision périodique : caisses non clôturées + retards + échéances du jour.
function startSupervision() {
  let lastAutoBackup = 0;
  const AUTO_BACKUP_MS = 6 * 60 * 60 * 1000; // sauvegarde automatique toutes les 6 h
  let backupInProgress = false;
  const tick = () => {
    try {
      const db = getDb();
      const today = new Date().toISOString().slice(0, 10);
      runSupervisionJob(db);
      // Sauvegarde automatique régulière de la base centrale (indépendante des
      // exports utilisateurs, qui ne remplacent jamais la sauvegarde serveur).
      if (!backupInProgress && Date.now() - lastAutoBackup > AUTO_BACKUP_MS) {
        backupInProgress = true;
        const { createBackup } = require('./services/backup');
        createBackup(db).then(({dbBackup}) => {
          lastAutoBackup = Date.now();
          console.log('[backup] sauvegarde automatique locale :', dbBackup);
        }).catch(e => {
          console.error('[backup] échec sauvegarde automatique :', e.message);
        }).finally(() => { backupInProgress = false; });
      }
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
