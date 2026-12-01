#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Point d'entrée Render (à la racine du dépôt)
# ============================================================
# 1) S'assurer que les dossiers de données existent.
# 2) Restaurer une sauvegarde vérifiée si la base est vide.
#    Ne jamais injecter de données de démonstration en production.
# 3) Démarrer le serveur API (Express, sert API + frontend statique).
# ============================================================
set -euo pipefail

cd /app
export NODE_ENV=production
export PORT="${PORT:-10000}"

mkdir -p /app/data/uploads /app/data/backups

echo "[ntl-caisse] Préparation de la base..."
# Migrations obligatoires pour tout le reste.
node -e "
  const { getDb, runMigrations } = require('./server/src/db/database');
  try {
    runMigrations();
    process.exit(0);
  } catch (e) {
    console.error('[ntl-caisse] Erreur migrations :', e.message);
    process.exit(2);
  }
"

# La restauration est autorisée uniquement si aucun utilisateur ou paiement
# n'existe. Si l'accès au dépôt privé échoue, on bloque le démarrage au lieu
# d'injecter des comptes/données de démonstration en production.
node scripts/restore-from-github.js

echo "[ntl-caisse] Base prête. Démarrage du serveur sur le port ${PORT}..."

exec node server/src/index.js
