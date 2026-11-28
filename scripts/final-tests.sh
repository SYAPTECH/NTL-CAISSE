#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Tests de Livraison Finale (orchestrateur)
# ============================================================
set -u
cd "$(dirname "$0")/.."

PM2="node_modules/.bin/pm2"
BASE="http://127.0.0.1:3000"
TODAY=$(date +%Y-%m-%d)
PASS=0; FAIL=0

check() { if [ "$1" = "0" ]; then PASS=$((PASS+1)); echo "  ✓ $2"; else FAIL=$((FAIL+1)); echo "  ✗ $2"; fi; }

# Token admin obtenu une seule fois
get_token() {
  for i in 1 2 3 4 5; do
    TOK=$(curl -sf -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
      -d '{"username":"admin","password":"Admin@ntl!2026"}' \
      | python3 -c 'import sys,json;print(json.load(sys.stdin)["accessToken"])' 2>/dev/null)
    if [ -n "$TOK" ]; then echo "$TOK"; return 0; fi
    sleep 2
  done
  return 1
}

echo "========================================"
echo "  NTL GESTION CAISSE — Tests Finals (shell)"
echo "========================================"

# --- 0. Serveur actif sous PM2 ---
echo ""
echo "[0] Serveur PM2 actif"
APP_STATUS=$("$PM2" jlist 2>/dev/null | python3 -c "import sys,json;a=json.load(sys.stdin)[0];print(a['pm2_env']['status'])" 2>/dev/null || echo "absent")
check "$([ "$APP_STATUS" = "online" ] && echo 0 || echo 1)" "Serveur PM2 en ligne (état: $APP_STATUS)"
curl -sf "$BASE/api/health" >/dev/null 2>&1
check "$?" "Health check HTTP 200"

# --- 1-4. Tests node (multi-appareils, sync, caisse, sauvegarde, sécurité) ---
echo ""
echo "[1-4] Multi-appareils, synchronisation, caisse, sauvegarde, sécurité"
node scripts/final-delivery-tests.js
check "$([ $? -eq 0 ] && echo 0 || echo 1)" "Tests node (multi-appareils, sync, caisse, sauvegarde, sécurité)"

# --- 5. Redémarrage PM2 & récupération des données ---
echo ""
echo "[5] Redémarrage serveur & récupération des données persistantes"
# Un seul login admin, réutilisé (JWT stateless, reste valide après redémarrage PM2)
ADMIN_TOKEN=$(get_token)
COUNT_BEFORE=$(curl -sf "$BASE/api/payments?date=$TODAY" -H "Authorization: Bearer $ADMIN_TOKEN" \
  | python3 -c 'import sys,json;print(len(json.load(sys.stdin)))' 2>/dev/null || echo 0)
echo "  → Versements avant redémarrage : $COUNT_BEFORE"

"$PM2" restart ntl-caisse-api >/dev/null 2>&1
# Attendre que le serveur soit de retour
for i in $(seq 1 20); do
  curl -sf "$BASE/api/health" >/dev/null 2>&1 && break
  sleep 1
done
HEALTH_AFTER=$(curl -sf -o /dev/null -w '%{http_code}' "$BASE/api/health" 2>/dev/null || echo 000)
check "$([ "$HEALTH_AFTER" = "200" ] && echo 0 || echo 1)" "Serveur sain après redémarrage PM2 (HTTP $HEALTH_AFTER)"

ADMIN_TOKEN=$(get_token)
COUNT_AFTER=$(curl -sf "$BASE/api/payments?date=$TODAY" -H "Authorization: Bearer $ADMIN_TOKEN" \
  | python3 -c 'import sys,json;print(len(json.load(sys.stdin)))' 2>/dev/null || echo 0)
echo "  → Versements après redémarrage : $COUNT_AFTER"
check "$([ "$COUNT_AFTER" = "$COUNT_BEFORE" ] && [ "$COUNT_AFTER" != "0" ] && echo 0 || echo 1)" "Données persistantes récupérées ($COUNT_AFTER = $COUNT_BEFORE)"

# --- 6. Restauration d'une sauvegarde ---
echo ""
echo "[6] Restauration d'une sauvegarde"
BK_LIST=$(curl -sf "$BASE/api/backups" -H "Authorization: Bearer $ADMIN_TOKEN" 2>/dev/null)
BK_NAME=$(echo "$BK_LIST" | python3 -c 'import sys,json;b=[x for x in json.load(sys.stdin) if x["name"].startswith("ntl-caisse-")];print(b[0]["name"] if b else "")' 2>/dev/null)
if [ -n "$BK_NAME" ]; then
  RESTORE=$(curl -sf -X POST "$BASE/api/backups/restore" -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H 'Content-Type: application/json' -d "{\"name\":\"$BK_NAME\"}" \
    -o /dev/null -w '%{http_code}' 2>/dev/null)
  check "$([ "$RESTORE" = "200" ] && echo 0 || echo 1)" "Restauration depuis sauvegarde « $BK_NAME » (HTTP $RESTORE)"
  sleep 2
  HEALTH_POST=$(curl -sf -o /dev/null -w '%{http_code}' "$BASE/api/health" 2>/dev/null || echo 000)
  check "$([ "$HEALTH_POST" = "200" ] && echo 0 || echo 1)" "Serveur sain après restauration (HTTP $HEALTH_POST)"
else
  check 1 "Sauvegarde disponible pour restauration"
fi

echo ""
echo "========================================"
echo "  RÉSUMÉ FINAL : $PASS réussis, $FAIL échoués"
echo "========================================"
exit $FAIL
