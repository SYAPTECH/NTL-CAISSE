# NTL GESTION CAISSE — Déploiement sur Oracle Cloud Always Free

**Choix d'hébergement : Oracle Cloud Always Free** (après comparaison)

## Pourquoi Oracle Cloud Always Free

| Critère | Oracle Cloud Always Free | Render | Autres |
|---------|--------------------------|--------|--------|
| Durée | **Permanent** (sans date d'expiration) | Permanent, mais instance libre-service limitée | AWS/Azure : crédits limités (6-12 mois) |
| Ressources | **2 OCPU ARM + 12 Go RAM** (Ampere A1, après réduction juin 2026) | 0,1-0,5 vCPU, 512 Mo | Micro 1 Go |
| Accès root | **Complet** (VM à part entière) | Limité (sandbox) | Varie |
| Base persistante | **Oui** (bloc 200 Go, SQLite sur disque) | Oui | Oui |
| Migration future | **Vers un serveur payant direct** (VM, docker) | Moins flexible | — |
| HTTPS | **Let's Encrypt via nginx** | Automatique | — |
| Maintenance en veille | **Non** (VM always-free non mise en veille) | Certains plans se mettent en veille | — |

Oracle Cloud offre la **stabilité maximale**, des **ressources suffisantes** pour
Node + SQLite + nginx + PM2 + supervision, une **base persistante**, et aucune
date d'expiration. C'est le choix optimal pour une disponibilité maximale.

## Architecture de déploiement

```
Internet (HTTPS)
    │
    ▼
Oracle Cloud VM (Always Free, ARM Ampere A1)
  ┌─────────────────────────────────────┐
  │ nginx (proxy HTTPS, Let's Encrypt)  │  ← adresse web permanente HTTPS
  │   ├── /api/*  → Node :3000          │
  │   └── /       → client buildé       │
  ├─────────────────────────────────────┤
  │ PM2 (ntl-caisse-api)                │  ← redémarrage auto, anti-crash
  │ Node.js + Express + SQLite          │
  │ data/ntl-caisse.db (persistent)    │  ← base persistante
  ├─────────────────────────────────────┤
  │ Cron : supervise.sh (5 min)         │  ← health checks + récupération
  │ Cron : backup.sh (2h, rotation 14j) │  ← sauvegardes quotidiennes
  │ Supervision 24h/24                  │
  └─────────────────────────────────────┘
```

## Prérequis Oracle Cloud

1. Un **compte Oracle Cloud** (gratuit).
2. **Always Free ARM** (Ampere A1) alloué : 2 OCPU + 12 Go RAM + 200 Go disque.
   Si l'allocation ARM est épuisée, relancer l'allocation ou utiliser les 2 AMD micro.
3. Un **domaine** pointant vers l'IP de la VM (pour Let's Encrypt).

## Méthode recommandée : installateur automatisé

Le répertoire `deploy/` contient **`install-oracle.sh`**, un installateur **autonome**
qui automatise toutes les étapes (Node 22 LTS, déps, build, secrets, base, PM2,
nginx, HTTPS, pare-feu, cron). Il est **sûr et testé**.

### Mode d'emploi (sur la VM Oracle)

```bash
# Télécharger le paquet (ou copier le tar.gz sur la VM)
NTL_PACKAGE=/chemin/ntl-caisse-package.tar.gz \
NTL_DOMAIN=ntlcaisse.com \
sudo -E bash install-oracle.sh
```

- **`NTL_PACKAGE`** : chemin local du paquet `ntl-caisse-package.tar.gz` (ou son URL HTTPS).
- **`NTL_DOMAIN`** : domaine (défaut `ntlcaisse.com`).
- L'installateur gère automatiquement : décompression du paquet, **Node 22 LTS**
  (binaire officiel, adapté à ARM/x64), outils de build, permissions, deps,
  build client, `JWT_SECRET`, seed, PM2 + démarrage, nginx, certbot, ufw, cron.
- Il vérifie en fin de course `https://$DOMAIN/api/health`.

> **Note :** le domaine doit pointer vers l'IP de la VM pour certbot. Si le DNS
> n'est pas actif, l'installateur affiche un avertissement — relancer certbot
> après raccordement.

## Étapes manuelles (fallback / comprendre le déploiement)

### 1. Réserver l'instance ARM (Always Free)

Dans l'OCI Console :
- **Compute → Instances → Create**
- Image : **Oracle Linux 9** (ARM) ou **Ubuntu 22.04** (ARM)
- Forme : **Ampere A1** (VM.Standard.A1.Flex), **2 OCPU + 12 Go RAM**
- Disk : **200 Go** (Block Storage, persistent)
- SSH key : générer/déposer une clé
- **Always Free** : la forme Ampere A1.Flex est dans l'allocation always-free.

### 2. Connecter et préparer la VM

```bash
ssh -i ~/.ssh/ntl.key oracle@<IP-DE-LA-VM>

# Mise à jour (Node 22 LTS est installé automatiquement par l'installateur)
sudo apt update && sudo apt upgrade -y
```

### 3. Déployer l'application

> **Structure :** les dépendances du **serveur sont à la racine** du projet
> (`package.json` racine), le **client** est dans `client/`.

```bash
mkdir -p /var/www/ntl-caisse
# copier les fichiers du projet dans /var/www/ntl-caisse

cd /var/www/ntl-caisse

# Dépendances serveur (racine) + build client
npm install --omit=dev
cd client && npm install --omit=dev && npm run build && cd ..

# Variables de production
cp deploy/.env.production.example .env.production
sudo nano .env.production   # JWT_SECRET (openssl rand -hex 32), DB_FILE, UPLOAD_DIR

# Initialiser la base (prod)
npm run seed
```

### 4. PM2 (redémarrage automatique + anti-crash)

```bash
# pm2 est dans les dépendances du projet
node_modules/.bin/pm2 start deploy/pm2-ecosystem.config.js
node_modules/.bin/pm2 save
# PM2 au démarrage du système
sudo env PATH=$PATH:/usr/bin $(which node_modules/.bin/pm2) startup systemd -u $(whoami) --hp ~
```

### 5. nginx + HTTPS

```bash
sudo cp deploy/nginx-ntl-caisse.conf /etc/nginx/sites-available/ntl-caisse
sudo ln -s /etc/nginx/sites-available/ntl-caisse /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d ntl-caisse.example.com
```

### 6. Supervision + sauvegardes (cron)

```bash
# Health check toutes les 5 minutes
(sudo crontab -l 2>/dev/null; echo '*/5 * * * * /var/www/ntl-caisse/deploy/supervise.sh >> /var/log/ntl-supervision.log 2>&1') | sudo crontab -

# Sauvegarde quotidienne à 2h
(sudo crontab -l 2>/dev/null; echo '0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1') | sudo crontab -
```

### 7. Sauvegardes hors-serveur (indépendantes)

Oracle Cloud fournit **Object Storage** (20 Go always-free) pour les sauvegardes
hors du serveur. Synchroniser les archives :
```bash
# Dans backup.sh, ajouter un push vers Object Storage (OCI CLI)
# ou un rsync vers un volume externe / NFS.
```

### 8. Vérification finale

```bash
curl -s https://ntl-caisse.example.com/api/health
# → {"ok":true,"app":"NTL GESTION CAISSE","developer":"SYAPTECH"}

sudo systemctl status ntl-caisse   # si systemd ; sinon pm2 status
node_modules/.bin/pm2 status
```

## Migration future vers un serveur payant

L'architecture est **invariante** :
- Le projet est une **VM standard** (pas d'état spécifique à Oracle).
- Pour migrer : récupérer `data/` (base + uploads), redéployer sur le nouveau
  serveur, reconfigurer nginx/PM2/cron.
- Le schéma SQLite est portable.

## Anti-sleep & disponibilité

- **Oracle Cloud Always Free** : la VM **ne se met pas en veille** (contrairement
  à certains hébergeurs libre-service).
- **PM2** : redémarrage automatique après crash ou dépassement mémoire.
- **Supervision** : health check toutes les 5 min + récupération automatique.
- **Heartbeat** : chaque health check maintient l'instance active.
