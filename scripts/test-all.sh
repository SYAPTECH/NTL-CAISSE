#!/usr/bin/env bash
# Suite de test complète NTL GESTION CAISSE : réinitialisation de la base de test,
# démarrage du serveur, exécution des 30 scénarios obligatoires.
set -e
cd "$(dirname "$0")/.."

echo "==> Arrêt des serveurs NTL en cours"
# Capturer PIDs par port (robuste contre les lancements depuis server/ ou root).
PORT_PID=$(ss -ltnp 2>/dev/null | grep ':3000' | grep -oP 'pid=\K[0-9]+' | head -1 || true)
[ -n "$PORT_PID" ] && kill -9 "$PORT_PID" 2>/dev/null || true
pkill -f "src/index.js" 2>/dev/null || true
sleep 1

echo "==> Réinitialisation de la base de données de test"
rm -f data/ntl-caisse.db data/ntl-caisse.db-wal data/ntl-caisse.db-shm
npm run seed > /dev/null 2>&1

echo "==> Démarrage du serveur API"
node server/src/index.js > /tmp/ntl-server-test.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

# Vérifier que le serveur a réellement pris le port (pas un serveur laissé par une
# exécution précédente).
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:3000/api/health > /dev/null 2>&1; then break; fi
  sleep 1
done
if ! curl -sf http://127.0.0.1:3000/api/health > /dev/null 2>&1; then
  echo "serveur non démarré :"; cat /tmp/ntl-server-test.log; exit 1
fi
if ! ps -p $SERVER_PID > /dev/null 2>&1; then
  echo "le processus serveur a quitté :"; cat /tmp/ntl-server-test.log; exit 1
fi

echo "==> Exécution des tests"
node scripts/run-tests.js
RESULT=$?
kill $SERVER_PID 2>/dev/null || true
exit $RESULT
