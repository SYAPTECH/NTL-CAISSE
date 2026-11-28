#!/usr/bin/env bash
# ============================================================
# NTL GESTION CAISSE — Installation automatisée (Oracle Cloud Always Free)
# ============================================================
# Exécuter sur la VM Oracle Cloud comme utilisateur avec sudo.
# Installe : Node 22 LTS, déps, build client, secrets, base, PM2,
#           nginx, HTTPS (Let's Encrypt), cron (supervision + backups).
#
# Usage :
#   sudo -E NTL_DOMAIN=ntlcaisse.com NTL_PACKAGE=/chemin/ntl-caisse-package.tar.gz \
#       bash deploy/install-oracle.sh
#
# Paramètres (variables d'environnement) :
#   NTL_DOMAIN   Domaine officiel (défaut : ntlcaisse.com)
#   NTL_PACKAGE  Chemin local ou URL HTTPS du paquet tar.gz (décompression auto)
#   NTL_ROOT     Racine de déploiement (défaut : /var/www/ntl-caisse)
# ============================================================
set -euo pipefail

ROOT="${NTL_ROOT:-/var/www/ntl-caisse}"
DOMAIN="${NTL_DOMAIN:-ntlcaisse.com}"
PACKAGE="${NTL_PACKAGE:-}"

echo "=============================================="
echo "  NTL GESTION CAISSE — Installation Oracle Cloud"
echo "  Racine : $ROOT | Domaine : $DOMAIN"
echo "=============================================="

# ---- 0. Prérequis système (basique) + architecture ----
ARCH=$(uname -m)
echo "→ Architecture : $ARCH"

echo "→ Mise à jour du système et installation des outils de base..."
if command -v apt-get >/dev/null 2>&1; then
  sudo apt update -y
  sudo apt install -y curl xz-utils ca-certificates build-essential python3 make g++ cron nginx
elif command -v dnf >/dev/null 2>&1; then
  sudo dnf install -y curl xz ca-certificates gcc gcc-c++ make python3 cronie nginx || true
elif command -v yum >/dev/null 2>&1; then
  sudo yum install -y curl xz ca-certificates gcc gcc-c++ make python3 cronie nginx || true
else
  echo "✗ Système non reconnu (ni apt, ni dnf/yum)."
  exit 1
fi

# ---- 1. Node.js 22 LTS (binaire officiel, adapté à l'architecture) ----
echo "→ Installation de Node.js 22 LTS..."
NODE_MAJOR=22
NODE_VERSION=$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/" 2>/dev/null \
  | grep -oE "node-v[0-9]+\.[0-9]+\.[0-9]+-linux-${ARCH}\.tar\.xz" | head -1)
if [ -z "$NODE_VERSION" ]; then
  # fallback architecture
  case "$ARCH" in
    aarch64) ARCH_USE=arm64 ;;
    x86_64)  ARCH_USE=x64 ;;
    *) ARCH_USE="$ARCH" ;;
  esac
  NODE_VERSION=$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/" 2>/dev/null \
    | grep -oE "node-v[0-9]+\.[0-9]+\.[0-9]+-linux-${ARCH_USE}\.tar\.xz" | head -1)
fi
if [ -z "$NODE_VERSION" ]; then
  echo "✗ Impossible de déterminer la version Node 22 pour $ARCH."
  exit 1
fi
NODE_TARBALL="$NODE_VERSION"
echo "  → $NODE_TARBALL"
curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/$NODE_TARBALL" -o /tmp/node.tar.xz
sudo rm -rf /usr/local/lib/nodejs
sudo mkdir -p /usr/local/lib/nodejs
sudo tar -xJf /tmp/node.tar.xz -C /usr/local/lib/nodejs
NODE_DIR=$(sudo ls -d /usr/local/lib/nodejs/node-v* | head -1)
sudo ln -sf "$NODE_DIR/bin/node" /usr/local/bin/node
sudo ln -sf "$NODE_DIR/bin/npm"  /usr/local/bin/npm
sudo ln -sf "$NODE_DIR/bin/npx"  /usr/local/bin/npx
hash -r 2>/dev/null || true
echo "✓ Node $(node -v) / npm $(npm -v)"

# certbot (Let's Encrypt)
echo "→ Certbot..."
if command -v apt-get >/dev/null 2>&1; then
  sudo apt install -y certbot python3-certbot-nginx
else
  sudo dnf install -y certbot python3-certbot-nginx || sudo yum install -y certbot python3-certbot-nginx || true
fi

# ---- 2. Dépôt du projet ----
echo "→ Dépôt du projet dans $ROOT..."
sudo mkdir -p "$ROOT"
if [ ! -f "$ROOT/server/src/index.js" ]; then
  if [ -z "$PACKAGE" ]; then
    echo "✗ Le projet n'est pas dans $ROOT et aucun paquet fourni (NTL_PACKAGE)."
    echo "  Lancez avec :"
    echo "    NTL_PACKAGE=/chemin/ntl-caisse-package.tar.gz NTL_DOMAIN=$DOMAIN sudo -E bash deploy/install-oracle.sh"
    exit 1
  fi
  echo "→ Décompression du paquet $PACKAGE ..."
  if [[ "$PACKAGE" == http* ]]; then
    tmp=$(mktemp -d)
    curl -fsSL "$PACKAGE" -o "$tmp/pkg.tar.gz" || { echo "✗ Téléchargement du paquet échoué"; exit 1; }
    ( cd "$ROOT" && sudo tar xzf "$tmp/pkg.tar.gz" --strip-components=1 ) || { echo "✗ Décompression échouée"; rm -rf "$tmp"; exit 1; }
    rm -rf "$tmp"
  else
    [ -f "$PACKAGE" ] || { echo "✗ Paquet introuvable : $PACKAGE"; exit 1; }
    ( cd "$ROOT" && sudo tar xzf "$PACKAGE" --strip-components=1 ) || { echo "✗ Décompression échouée"; exit 1; }
  fi
  echo "✓ Projet déposé dans $ROOT"
else
  echo "✓ Projet déjà présent dans $ROOT"
fi

# ---- 3. Permissions AVANT npm install (évite les EACCES) ----
echo "→ Permissions..."
sudo mkdir -p "$ROOT/data" "$ROOT/data/uploads" "$ROOT/data/backups" "$ROOT/logs"
sudo chown -R "$(whoami):$(whoami)" "$ROOT"

# ---- 4. Dépendances + build ----
echo "→ Dépendances serveur (racine)..."
( cd "$ROOT" && npm install --omit=dev )
echo "→ Dépendances + build client..."
( cd "$ROOT/client" && npm install --omit=dev && npm run build )

# ---- 5. Secrets de production ----
echo "→ Configuration des secrets..."
if [ ! -f "$ROOT/.env.production" ]; then
  cp "$ROOT/deploy/.env.production.example" "$ROOT/.env.production"
  SECRET=$(openssl rand -hex 32)
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$SECRET|" "$ROOT/.env.production"
  sed -i "s|^DB_FILE=.*|DB_FILE=$ROOT/data/ntl-caisse.db|" "$ROOT/.env.production"
  sed -i "s|^UPLOAD_DIR=.*|UPLOAD_DIR=$ROOT/data/uploads|" "$ROOT/.env.production"
  echo "✓ Secrets générés (JWT_SECRET=$SECRET)"
else
  echo "✓ .env.production déjà présent (conservé)"
fi

# ---- 6. Base de données + seed ----
echo "→ Initialisation de la base (seed)..."
( cd "$ROOT" && npm run seed )

# ---- 7. PM2 (redémarrage automatique + anti-crash) ----
echo "→ PM2 (redémarrage automatique)..."
( cd "$ROOT" && node_modules/.bin/pm2 start deploy/pm2-ecosystem.config.js )
( cd "$ROOT" && node_modules/.bin/pm2 save )
sudo env PATH=$PATH:/usr/local/bin:/usr/bin "$ROOT/node_modules/.bin/pm2" startup systemd -u "$(whoami)" --hp ~ || true

# ---- 8. nginx + HTTPS ----
echo "→ nginx + HTTPS..."
sudo cp "$ROOT/deploy/nginx-ntl-caisse.conf" /etc/nginx/sites-available/ntl-caisse
sudo sed -i "s/ntl-caisse.example.com/$DOMAIN/g" /etc/nginx/sites-available/ntl-caisse
# Serveurs www + apex
sudo sed -i "s|server_name $DOMAIN;|server_name $DOMAIN www.$DOMAIN;|g" /etc/nginx/sites-available/ntl-caisse
sudo ln -sf /etc/nginx/sites-available/ntl-caisse /etc/nginx/sites-enabled/ntl-caisse
sudo nginx -t && sudo systemctl reload nginx
# Let's Encrypt (non-interactif). Le domaine doit pointer vers la VM.
if sudo certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --agree-tos --non-interactive --email "admin@ntlcaisse.com" 2>/dev/null; then
  echo "✓ Certificat Let's Encrypt actif"
else
  echo "⚠ Certbot : domaine/DNS à vérifier (le domaine doit pointer vers la VM)."
  echo "  Après raccordement DNS, relancer : sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN"
fi

# ---- 9. Pare-feu système (ufw, si disponible) ----
if command -v ufw >/dev/null 2>&1; then
  echo "→ Pare-feu ufw..."
  sudo ufw allow 22/tcp >/dev/null 2>&1 || true
  sudo ufw allow 80/tcp >/dev/null 2>&1 || true
  sudo ufw allow 443/tcp >/dev/null 2>&1 || true
  sudo ufw --force enable >/dev/null 2>&1 || true
  echo "✓ ufw activé (22, 80, 443)"
else
  echo "⚠ ufw absent — le pare-feu est configuré côté OCI (Security List : 22, 80, 443)."
fi

# ---- 10. Cron supervision + sauvegardes ----
echo "→ Cron (supervision + sauvegardes)..."
( sudo crontab -l 2>/dev/null | grep -v 'supervise.sh\|backup.sh' ; \
  echo '*/5 * * * * /var/www/ntl-caisse/deploy/supervise.sh >> /var/log/ntl-supervision.log 2>&1' ; \
  echo '0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1' ) | sudo crontab -
echo "✓ Cron installé (supervision 5 min, backup 2h)"

# ---- 11. Vérification ----
echo "→ Vérification..."
sleep 5
if curl -sf "https://$DOMAIN/api/health" >/dev/null 2>&1; then
  echo "✓ HTTPS actif : https://$DOMAIN/api/health"
elif curl -sf "http://127.0.0.1:3000/api/health" >/dev/null 2>&1; then
  echo "✓ API locale OK (HTTPS à vérifier — domaine/DNS/certificat)"
else
  echo "✗ Serveur non accessible — vérifier PM2 (pm2 logs ntl-caisse-api)"
  exit 1
fi

echo "=============================================="
echo "  ✓ INSTALLER RÉUSSI"
echo "  URL : https://$DOMAIN"
echo "=============================================="
