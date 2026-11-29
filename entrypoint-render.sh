#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Point d'entrée Render (à la racine du dépôt)
# ============================================================
# 1) S'assurer que les dossiers de données existent.
# 2) Initialiser la base SI elle est vide (premier déploiement).
#    La seed est IDEMPOTENTE (ON CONFLICT DO NOTHING).
# 3) Démarrer le serveur API (Express, sert API + frontend statique).
# ============================================================
set -euo pipefail

cd /app
export NODE_ENV=production
export PORT="${PORT:-10000}"

mkdir -p /app/data/uploads /app/data/backups

echo "[ntl-caisse] Préparation de la base..."
# Vérifier si la base contient déjà des utilisateurs.
# Si non (DB vide/absente) → lancer la seed (comptes par défaut).
node -e "
  const { getDb, runMigrations } = require('./server/src/db/database');
  try {
    runMigrations();
    const db = getDb();
    const n = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    process.exit(n > 0 ? 0 : 1);
  } catch (e) {
    console.error('[ntl-caisse] Erreur pré-seed :', e.message);
    process.exit(2);
  }
" 2>/dev/null || node server/src/seed/seed.js

echo "[ntl-caisse] Base prête. Démarrage du serveur sur le port ${PORT}..."

# Restauration automatique de la base depuis la sauvegarde GitHub après un
# redéploiement (le disque Render gratuit est éphèmere). Si la base contient
# déjà des versements, le script ne fait rien. Sinon, il récupère la dernière
# sauvegarde .db sur la branche « backups » et restaure la base.
node scripts/restore-from-github.js || true

exec node server/src/index.js
