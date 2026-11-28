/**
 * NTL GESTION CAISSE — Écosystème PM2
 * ============================================================
 * Gère le serveur API avec :
 *  - Redémarrage automatique après un crash (autorestart)
 *  - Surveillance de la mémoire et redémarrage si dépasse la limite
 *  - Journalisation + logs
 *  - Keep-Alive : PM2 maintient le processus actif.
 *
 * Utilisation :
 *   node_modules/.bin/pm2 start deploy/pm2-ecosystem.config.js
 *   node_modules/.bin/pm2 save
 *   node_modules/.bin/pm2 startup   # redémarrage au boot du serveur
 */
module.exports = {
  apps: [
    {
      name: 'ntl-caisse-api',
      cwd: './server',
      script: 'src/index.js',
      // Variables d'environnement (charge .env.production si présent)
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      // Redémarrage automatique en cas de crash ou arrêt.
      autorestart: true,
      // Redémarrer si la mémoire dépasse 350 Mo (anti-fuite mémoire).
      // Limite abaissée pour la VM GCP e2-micro (1 Go RAM total, partagé
      // avec nginx + système) afin d'éviter tout OOM.
      max_memory_restart: '350M',
      // Redémarrage instantané, avec délai.
      restart_delay: 2000,
      restart_max: 20,
      // Journalisation
      output: './logs/ntl-api-out.log',
      error: './logs/ntl-api-err.log',
      merge_logs: true,
      time: true,
      // Garder le processus dans le même groupe pour une gestion simple.
      kill_timeout: 3000,
      // Rendre la sortie de PM2 propre.
      listen_timeout: 8000,
    },
  ],
};
