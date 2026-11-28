#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Sauvegarde automatique (cron / manuel)
# ============================================================
# Installer en cron (quotidien à 2h du matin) :
#   0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1
#
# Génère une sauvegarde SQLite + les uploads, avec rotation (14 jours).
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${NTL_BACKUP_DIR:-$ROOT/data/backups}"
DB_FILE="${DB_FILE:-$ROOT/data/ntl-caisse.db}"
UPLOAD_DIR="${UPLOAD_DIR:-$ROOT/data/uploads}"
STAMP=$(date +%Y%m%d-%H%M%S)
ARCHIVE="$BACKUP_DIR/ntl-caisse-$STAMP.tar.gz"

mkdir -p "$BACKUP_DIR"

echo "[$(date)] Sauvegarde NTL GESTION CAISSE..."

# Vérifier que la base existe
[ -f "$DB_FILE" ] || { echo "✗ Base introuvable : $DB_FILE"; exit 1; }

# Archiver base + uploads
tar -czf "$ARCHIVE" \
  -C "$ROOT/data" \
  "$(basename "$DB_FILE")" \
  "$(basename "$UPLOAD_DIR")" 2>/dev/null || {
  # fallback : base seule si uploads absent
  tar -czf "$ARCHIVE" -C "$ROOT/data" "$(basename "$DB_FILE")"
}

echo "✓ Sauvegarde créée : $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"

# Rotation : supprimer les archives > 14 jours
find "$BACKUP_DIR" -name "ntl-caisse-*.tar.gz" -mtime +14 -delete
echo "✓ Rotation effectuée (14 jours conservés)"
