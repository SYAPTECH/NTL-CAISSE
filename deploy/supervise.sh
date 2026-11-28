#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Supervision 24h/24 (Health Check + Keep-Alive)
# ============================================================
# Vérifie la santé de l'application toutes les 5 minutes :
#   1. Health check HTTP /api/health
#   2. Vérifie que le processus PM2 est actif
#   3. En cas de panne : relance automatiquement via PM2
#   4. Heartbeat : écrit une trace de supervision (détecte les pannes)
#
# Installer en cron (toutes les 5 minutes) :
#   */5 * * * * /var/www/ntl-caisse/deploy/supervise.sh >> /var/log/ntl-supervision.log 2>&1
#
# N' contourne aucune restriction de l'hébergeur : le heartbeat est un
# véritable appel HTTP au serveur, ce qui maintient l'instance active
# (Oracle Cloud ne met pas en veille les VM always-free, mais cela
# garantit une détection rapide et une récupération automatique).
# ============================================================
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PM2="$ROOT/node_modules/.bin/pm2"
URL="${NTL_HEALTH_URL:-http://127.0.0.1:3000/api/health}"
LOG_DIR="$ROOT/logs"
HEARTBEAT="$LOG_DIR/heartbeat.log"
ALERT="$LOG_DIR/alerts.log"

mkdir -p "$LOG_DIR"
STAMP=$(date +'%Y-%m-%d %H:%M:%S')

# --- 1. Health check HTTP ---
HTTP_CODE=$(curl -sf -o /dev/null -w '%{http_code}' --max-time 10 "$URL" 2>/dev/null || echo "000")

if [ "$HTTP_CODE" = "200" ]; then
  # OK : heartbeat
  echo "[$STAMP] ✓ HEARTBEAT OK (HTTP $HTTP_CODE)" >> "$HEARTBEAT"
  # Trimmer le heartbeat pour garder les dernières 200 lignes
  tail -n 200 "$HEARTBEAT" > "$HEARTBEAT.tmp" && mv "$HEARTBEAT.tmp" "$HEARTBEAT"
  exit 0
fi

# --- 2. Panne détectée — diagnostic ---
echo "[$STAMP] ✗ ALERTE : health check HTTP=$HTTP_CODE" >> "$ALERT"

# Vérifier PM2
if [ -x "$PM2" ]; then
  PM2_STATUS=$("$PM2" jlist 2>/dev/null | python3 -c "
import sys, json
try:
    apps = json.load(sys.stdin)
    for a in apps:
        print(a.get('name','?'), a.get('pm2_env',{}).get('status','?'))
except Exception as e:
    print('erreur', e)
" 2>/dev/null || echo "indisponible")
  echo "[$STAMP] État PM2 : $PM2_STATUS" >> "$ALERT"

  # --- 3. Récupération automatique : relancer via PM2 ---
  echo "[$STAMP] Tentative de relance automatique via PM2..." >> "$ALERT"
  "$PM2" restart ntl-caisse-api >> "$ALERT" 2>&1 || "$PM2" start "$ROOT/deploy/pm2-ecosystem.config.js" >> "$ALERT" 2>&1

  sleep 5
  # Re-vérifier
  HTTP_CODE2=$(curl -sf -o /dev/null -w '%{http_code}' --max-time 10 "$URL" 2>/dev/null || echo "000")
  if [ "$HTTP_CODE2" = "200" ]; then
    echo "[$STAMP] ✓ RÉCUPÉRATION RÉUSSIE (HTTP $HTTP_CODE2 après relance)" >> "$ALERT"
    echo "[$STAMP] ✓ HEARTBEAT OK (récupéré)" >> "$HEARTBEAT"
  else
    echo "[$STAMP] ✗ RÉCUPÉRATION ÉCHOUEE (HTTP $HTTP_CODE2) — intervention manuelle requise" >> "$ALERT"
  fi
else
  echo "[$STAMP] ✗ PM2 non disponible — lancer manuellement : node server/src/index.js" >> "$ALERT"
fi

# Trim des alertes
tail -n 200 "$ALERT" > "$ALERT.tmp" 2>/dev/null && mv "$ALERT.tmp" "$ALERT"
