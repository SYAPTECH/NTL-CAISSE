#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Script de déploiement de production
# ============================================================
# Utilisation :
#   ./deploy/deploy.sh [--env production] [--reset-db]
#
# Ce script :
#   1. Vérifie les prérequis (Node, npm, nginx, certbot)
#   2. Installe les dépendances serveur + client
#   3. Builde le client React (client/dist)
#   4. (Option) réinitialise/sème la base
#   5. Recharge le service systemd
#   6. Vérifie la santé (/api/health)
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV="${NTL_ENV:-production}"
RESET_DB="false"
[ "${1:-}" = "--reset-db" ] && RESET_DB="true"

echo "============================================"
echo "  NTL GESTION CAISSE — Déploiement ($ENV)"
echo "  Racine : $ROOT"
echo "============================================"

# ---- 1. Prérequis ----
command -v node >/dev/null || { echo "✗ Node.js requis"; exit 1; }
command -v npm  >/dev/null || { echo "✗ npm requis"; exit 1; }
command -v nginx >/dev/null && NGINX=1 || NGINX=0
echo "✓ Node $(node -v) / npm $(npm -v)"
[ "$NGINX" = "1" ] && echo "✓ nginx présent (proxy HTTPS)" || echo "⚠ nginx absent (mode développement — API seule)"

# ---- 2. Variables d'environnement ----
ENV_FILE="$ROOT/.env.production"
if [ -f "$ENV_FILE" ]; then
  set -a; source "$ENV_FILE"; set +a
  echo "✓ Variables d'environnement chargées ($ENV_FILE)"
else
  echo "⚠ $ENV_FILE absent — vérifier les secrets avant mise en production"
fi

# ---- 3. Dépendances serveur ----
echo "→ Installation des dépendances serveur..."
cd "$ROOT/server"
npm install --omit=dev

# ---- 4. Dépendances + build client ----
echo "→ Installation des dépendances client..."
cd "$ROOT/client"
npm install --omit=dev
echo "→ Build de production du client..."
npm run build
echo "✓ Client buildé : $ROOT/client/dist"

# ---- 5. Base de données ----
if [ "$RESET_DB" = "true" ]; then
  echo "→ Réinitialisation de la base (DANGER : données actuelles perdues)..."
  rm -f "$ROOT/data/ntl-caisse.db" "$ROOT/data/ntl-caisse.db-wal" "$ROOT/data/ntl-caisse.db-shm"
  (cd "$ROOT" && npm run seed)
  echo "✓ Base réinitialisée et semée"
else
  echo "→ Base conservée (utiliser --reset-db pour une réinitialisation)"
fi

# ---- 6. Service systemd ----
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files 2>/dev/null | grep -q ntl-caisse; then
  echo "→ Rechargement du service systemd..."
  systemctl daemon-reload
  systemctl restart ntl-caisse
  echo "✓ Service systemd relancé"
else
  echo "⚠ Service systemd non détecté — relancer manuellement : cd server && node src/index.js"
fi

# ---- 7. Vérification de santé ----
echo "→ Vérification de santé..."
sleep 3
HEALTH=$(curl -sf http://127.0.0.1:3000/api/health || true)
if [ -n "$HEALTH" ]; then
  echo "✓ Serveur sain : $HEALTH"
else
  echo "✗ Serveur non accessible sur 3000 — vérifier les logs (journalctl -u ntl-caisse)"
  exit 1
fi

echo "============================================"
echo "  ✓ DÉPLOIEMENT RÉUSSI"
echo "============================================"
