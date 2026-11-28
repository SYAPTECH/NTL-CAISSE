# NTL GESTION CAISSE — Déploiement & Séparation démo/réel

## 1. Séparation des données : démo vs production

NTL GESTION CAISSE utilise **deux bases SQLite distinctes** pour que les données de démonstration ne soient jamais confondues avec les données réelles.

| Base | Fichier | Usage | Variable |
|------|---------|-------|----------|
| **Prod** | `data/ntl-caisse.db` | Données réelles de NTL | `DB_FILE` (vide = default) |
| **Démo** | `data/ntl-caisse.demo.db` | Données de démonstration | `DB_FILE=./data/ntl-caisse.demo.db` |

**Commandes :**
```bash
# Semer la base DEMO (données fictives, clairement identifiées)
DB_FILE=./data/ntl-caisse.demo.db npm run seed:demo

# Semer/lancer la base PROD
npm run seed

# Lancer le serveur sur la base démo
DB_FILE=./data/ntl-caisse.demo.db node server/src/index.js
```

**Règle impérative** : en production, `DB_FILE` doit pointer sur `ntl-caisse.db` (réelle).
Aucune transaction fictive ne doit être créée dans la base de production.

## 2. Prérequis du serveur de production

- Node.js 20+ (LTS)
- nginx (reverse proxy + HTTPS)
- Certbot (certificats Let's Encrypt)
- SQLite (embarqué via better-sqlite3 — aucune installation DB externe)
- Cron (sauvegardes automatiques)

## 3. Installation pas à pas

```bash
# 1. Cloner/copier le projet sur le serveur
sudo mkdir -p /var/www/ntl-caisse
sudo cp -r ./* /var/www/ntl-caisse/

# 2. Configuration des secrets
sudo cp deploy/.env.production.example /var/www/ntl-caisse/.env.production
sudo nano /var/www/ntl-caisse/.env.production   # remplacer JWT_SECRET etc.

# 3. Permissions
sudo chown -R www-data:www-data /var/www/ntl-caisse
sudo chmod -R 750 /var/www/ntl-caisse/data

# 4. Déploiement (build + déps + service)
sudo bash /var/www/ntl-caisse/deploy/deploy.sh

# 5. nginx + HTTPS
sudo cp deploy/nginx-ntl-caisse.conf /etc/nginx/sites-available/ntl-caisse
sudo ln -s /etc/nginx/sites-available/ntl-caisse /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d ntl-caisse.example.com

# 6. Service systemd
sudo cp deploy/ntl-caisse.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable ntl-caisse
sudo systemctl start ntl-caisse

# 7. Cron sauvegarde
(sudo crontab -l 2>/dev/null; echo '0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1') | sudo crontab -
```

## 4. Fichiers de déploiement

| Fichier | Rôle |
|---------|------|
| `deploy/.env.production.example` | Modèle des variables/secrets de production |
| `deploy/nginx-ntl-caisse.conf` | Reverse proxy HTTPS (Let's Encrypt) |
| `deploy/ntl-caisse.service` | Service systemd (processus Node, sécurité renforcée) |
| `deploy/deploy.sh` | Script de déploiement automatisé |
| `deploy/backup.sh` | Sauvegarde automatique + rotation |

## 5. Sécurité implémentée

- **JWT** avec token d'accès (1h) + refresh token (7j, haché SHA-256 en DB)
- **bcrypt** pour les mots de passe
- **helmet** (headers sécurisés) + **rate limiting** (login anti-brute-force)
- **Permissions côté serveur** : chaque rôle vérifié dans le middleware (pas juste masqué en UI)
- **Journal d'audit** immuable (création/validation/rejet/correction/clôture)
- **Cryptage des secrets** via env variables (jamais en clair dans le code)
- **Restrictions systemd** : `ProtectSystem=strict`, `NoNewPrivileges`, `PrivateTmp`
- **HTTPS obligatoire** via nginx (HSTS)

## 6. Vérification post-déploiement

```bash
curl -s http://127.0.0.1:3000/api/health
# → {"ok":true,"app":"NTL GESTION CAISSE","developer":"SYAPTECH"}

curl -sI https://ntl-caisse.example.com | head -5
# → 200 HTTP/2 + headers HSTS

sudo systemctl status ntl-caisse
```

## 7. Comptes administrateurs (prod)

| Rôle | Identifiant | Mot de passe |
|------|-------------|--------------|
| Administrateur | `admin` | `Admin@ntl!2026` |
| Direction NTL | `direction` | `Direction@ntl!2026` |
| Responsable financier | `financier` | `Financier@ntl!2026` |
| Caissier 1/2 | `caissier1`/`caissier2` | `Caisse@ntl!2026` |
| Responsable unité 1/2 | `resp1`/`resp2` | `Resp@ntl!2026` |

⚠ **Changer impérativement tous les mots de passe après le premier déploiement**
via l'interface Utilisateurs → Réinitialisation de mot de passe.
Les chauffeurs n'ont **aucun** accès à l'application.
