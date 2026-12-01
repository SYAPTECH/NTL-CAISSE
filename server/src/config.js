const path = require('path');
// Charger l'environnement de production explicitement.
// dotenv.config() par défaut ne charge que `.env` ; en production on charge
// `.env.production` (créé par l'installateur) qui écrase/complète `.env`.
const envFile = process.env.NODE_ENV === 'production' ? '.env.production' : '.env';
try { require('dotenv').config({ path: path.join(__dirname, '..', '..', envFile) }); } catch (e) { /* .env absent = fallback sur process.env */ }
// Toujours charger `.env` en base si présent (variables non-définies viennent de là).
try { require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') }); } catch (e) {}

module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  // Base de données : SQLite (better-sqlite3) — adaptation documentée (PostgreSQL
  // indisponible dans l'environnement de déploiement actuel). File réelle, WAL,
  // clés étrangères actives, transactions ACID.
  dbFile: process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'ntl-caisse.db'),
  uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'data', 'uploads'),
  jwtSecret: process.env.JWT_SECRET || 'ntl-caisse-secret-changer-en-production-SYAPTECH',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  refreshExpiresIn: process.env.REFRESH_EXPIRES_IN || '7d',
  rateLimitWindowMs: 15 * 60 * 1000,
  rateLimitMax: 20,
  clientDist: path.join(__dirname, '..', '..', 'client', 'dist'),
  appName: 'NTL GESTION CAISSE',
  company: 'NDAW TRANSPORTS LOGISTIQUE',
  developer: 'SYAPTECH',
  currency: 'FCFA',
  timezone: 'Africa/Dakar',
  // Identité visuelle NTL — logo officiel en couleur + slogan (§18).
  // Slogan officiel : « Votre partenaire de confiance, sur la route comme en affaires. »
  devise: 'Votre partenaire de confiance, sur la route comme en affaires.',
  address: 'KEUR MASSAR, ZONE MTOA',
  phone: '78 485 03 03',
};
