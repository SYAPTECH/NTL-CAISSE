# NTL GESTION CAISSE — Guide d'Installation

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**

Ce guide permet d'installer NTL GESTION CAISSE sur un serveur Linux (Ubuntu/Debian)
et de le rendre accessible en HTTPS.

## Prérequis

| Composant | Version |
|-----------|---------|
| OS | Linux Ubuntu 22.04+ / Debian |
| Node.js | 20.x LTS |
| npm | 10.x |
| nginx | 1.22+ |
| Certbot | 1.x (Let's Encrypt) |

## 1. Préparation du serveur

```bash
# Mise à jour
sudo apt update && sudo apt upgrade -y

# Installer Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Installer nginx + certbot
sudo apt install -y nginx certbot python3-certbot-nginx

# Créer l'utilisateur de service (optionnel mais recommandé)
sudo useradd -r -m -d /var/www/ntl-caisse -s /bin/bash ntlcaisse
```

## 2. Dépôt du code

```bash
sudo -u ntlcaisse mkdir -p /var/www/ntl-caisse
sudo -u ntlcaisse git clone <URL du dépôt> /var/www/ntl-caisse/
# ou copier les fichiers : sudo cp -r ./* /var/www/ntl-caisse/
```

## 3. Configuration des secrets

```bash
cd /var/www/ntl-caisse
cp deploy/.env.production.example .env.production

# Générer un secret JWT fort
sudo openssl rand -hex 32
# et coller la valeur dans .env.production (JWT_SECRET)

# Remplacer aussi DB_FILE et UPLOAD_DIR par les chemins absolus de production
sudo nano .env.production
```

## 4. Installer les dépendances et builder

```bash
# Serveur
cd /var/www/ntl-caisse/server && npm install --omit=dev

# Client
cd /var/www/ntl-caisse/client && npm install --omit=dev && npm run build
```

## 5. Initialiser la base

```bash
cd /var/www/ntl-caisse
npm run seed          # base de PRODUCTION (ntl-caisse.db)
# ou, pour une base de démo séparée :
DB_FILE=./data/ntl-caisse.demo.db npm run seed:demo
```

## 6. Service systemd

```bash
sudo cp deploy/ntl-caisse.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable ntl-caisse
sudo systemctl start ntl-caisse

# Vérifier
sudo systemctl status ntl-caisse
curl -s http://127.0.0.1:3000/api/health
```

## 7. nginx + HTTPS

```bash
# Configurer le reverse proxy
sudo cp deploy/nginx-ntl-caisse.conf /etc/nginx/sites-available/ntl-caisse
sudo ln -s /etc/nginx/sites-available/ntl-caisse /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Obtenir le certificat Let's Encrypt
sudo certbot --nginx -d ntl-caisse.example.com
```

## 8. Sauvegardes automatiques (cron)

```bash
(sudo crontab -l 2>/dev/null; echo '0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1') | sudo crontab -
```

## 9. Déploiement automatisé

Pour un déploiement complet en une commande :
```bash
sudo bash /var/www/ntl-caisse/deploy/deploy.sh
# Option : --reset-db pour réinitialiser la base (perte des données)
```

## 10. Vérification finale

```bash
# Santé API
curl -s https://ntl-caisse.example.com/api/health

# Page d'accueil
curl -sI https://ntl-caisse.example.com | head -5

# Service
sudo systemctl status ntl-caisse
```

## 11. Mise à jour

```bash
cd /var/www/ntl-caisse
# pull les changements
git pull
# rebuild + redémarrer
sudo bash deploy/deploy.sh
```

## 12. Désinstallation

```bash
sudo systemctl stop ntl-caisse && sudo systemctl disable ntl-caisse
sudo rm /etc/systemd/system/ntl-caisse.service && sudo systemctl daemon-reload
sudo rm /etc/nginx/sites-enabled/ntl-caisse
sudo rm -rf /var/www/ntl-caisse
```

## Procédures de sauvegarde et restauration

Voir `docs/04-SAUVEGARDE-RESTAURATION.md`.
