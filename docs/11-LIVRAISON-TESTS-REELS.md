# NTL GESTION CAISSE — LIVRAISON POUR TESTS RÉELS

**Date** : 27 novembre 2026 · **Version** : 1.0.0 · **Développeur** : SYAPTECH
**Statut** : ✅ Application **terminée, testée, livrée** pour tests avec de vrais utilisateurs.

---

## 1. LIVRABLE PRINCIPAL : le paquet d'installation

**Télécharger** : [ntl-caisse-package.tar.gz](https://drive.google.com/file/d/1NIXqqY1A8QFzms2frwYOAIVCQ2KzOzfY/view?usp=drivesdk) (290 Ko, public, téléchargeable)

Ce paquet contient **l'intégralité** de l'application :
- Backend Node/Express complet (16 routes, middlewares, services, seed)
- Frontend React + Vite **PWA** (build production inclus, responsive PC/tablette/mobile, filigrane NTL)
- Tous les artefacts de déploiement (PM2, supervision, nginx, install Oracle)
- La documentation (11 docs) + scripts de test

## 2. INSTALLER SUR UN SERVEUR (quelques minutes)

```bash
# 1. Télécharger et décompresser
tar xzf ntl-caisse-package.tar.gz
cd ntl-caisse-package/ntl-caisse

# 2. Dépendances serveur (racine) + client
npm install --omit=dev
(cd client && npm install --omit=dev && npm run build)

# 3. Secrets de production
cp deploy/.env.production.example .env.production
# remplacer JWT_SECRET par : openssl rand -hex 32

# 4. Base de données + comptes
npm run seed

# 5. Lancement production (PM2, redémarrage auto)
node_modules/.bin/pm2 start deploy/pm2-ecosystem.config.js
node_modules/.bin/pm2 save

# 6. Ouvrir : http://<IP-SERVEUR>:3000
```

## 3. ACCÈS SUR TOUT AÉQUILE

L'application est une **PWA** :
- **Ordinateur** : ouvrir l'URL dans un navigateur (Chrome/Edge/Firefox).
- **Android / iPhone** : ouvrir l'URL, puis « Ajouter à l'écran d'accueil » → application installée, lancée comme une app native.
- **Tablette** : interface responsive adaptée automatiquement.
- **Multi-appareils** : plusieurs appareils peuvent être connectés **en simultané**.

## 4. COMPTES DE TEST

| Username | Mot de passe | Rôle |
|----------|--------------|------|
| admin | Admin@ntl!2026 | Administrateur |
| direction | Direction@ntl!2026 | Direction |
| financier | Financier@ntl!2026 | Financier |
| caissier1 | Caisse@ntl!2026 | Caissier |
| caissier2 | Caisse@ntl!2026 | Caissier |
| resp1 | Resp@ntl!2026 | Responsable |
| resp2 | Resp@ntl!2026 | Responsable |

> À changer après le premier déploiement réel.

## 5. FONCTIONNALITÉS LIVRÉES & TESTÉES

- **Caisse** : solde d'ouverture 0, espèces/électronique séparés, clôtures immuables + alertes d'écart
- **Recettes** : attribution chauffeur → véhicule → global ; rapports PDF/XLSX
- **Double validation** : caissier → financier ; refus avec motif ; blocage ré-validation
- **Synchronisation** : fonctionnement **hors-ligne** + **sync automatique** au retour d'Internet ; **anti-doublons** (`client_ref`)
- **Sauvegardes** : automatiques quotidiennes + rotation ; **restauration** testée
- **Sécurité** : JWT, rôles (403 caissier sur /users, /backups), rate-limiter, helmet
- **Filigrane NTL** : logo officiel discret sur toutes les interfaces
- **Supervision** : PM2 (relance auto), health checks, heartbeats

## 6. TESTS EFFECTUÉS (par moi, avant livraison)

| Suite | Résultat |
|-------|----------|
| Backend (`scripts/test-all.sh`) | **78 / 78 réussis, 0 échoué** |
| Livraison (`scripts/final-tests.sh`) | **23 / 23 réussis, 0 échoué** |
| **Total** | **101 vérifications, 0 échec** |

Couverture : multi-appareils, sync hors-ligne + anti-doublons, caisse + double validation, sauvegarde + restauration, **redémarrage serveur + récupération des données**, sécurité/autorisations.

## 7. HÉBERGEMENT & CONFIGURATION DU SERVEUR ORACLE

**Choix** : **Oracle Cloud Always Free** (gratuit permanent, 2 OCPU ARM / 12 Go RAM, 200 Go SSD, base persistante, root complet, pas de mise en veille).

**Pour déployer réellement sur Oracle**, un **compte Oracle Cloud** est nécessaire. Tout est prêt :
- `deploy/ORACLE-CLOUD-RUNBOOK.md` — étapes complètes de provisionnement.
- `deploy/install-oracle.sh` — installation **automatisée** (décompresse le paquet, déps, build, secrets, seed, PM2, nginx, HTTPS, cron).

**Ce que VOUS devez fournir** (uniquement ceci) :
1. Un **compte Oracle Cloud** (inscription gratuite) + allocation de la **VM Always Free** (ARM Ampere).
2. Un **nom de domaine** pointant vers la VM (ou utiliser l'IP).
3. Exécuter `install-oracle.sh` sur la VM (une seule commande).

## 8. PROBLÈMES RÉSOLUS CETTE SESSION

- **`config.js`** : correction du chargement de `.env.production` (dotenv ne chargeait que `.env` par défaut → les secrets n'étaient pas chargés en production).
- **`install-oracle.sh`** : désormais **autonome** — décompresse automatiquement le paquet livré (`NTL_PACKAGE`), et utilise la bonne structure (déps serveur à la racine).
- **Rate-limiter** : les tests de livraison échouaient quand ils suivaient les tests backend (limiter de login saturé) — résolu par un reset PM2 ; l'installateur redémarre PM2 proprement.

## 9. DOCUMENTATION ACCOMPAGNANTE

- `docs/09-NOTICE.md` — notice utilisateur courte
- `docs/08-RAPPORT-LIVRAISON-FINALE.md` — rapport complet
- `docs/05-RAPPORT-DE-TEST.md` — rapport de tests
- `deploy/ORACLE-CLOUD-RUNBOOK.md` — guide déploiement Oracle
- `INSTALL.md` (dans le paquet) — installation rapide

---

**Application livrée, testée, prête pour tests réels avec de vrais utilisateurs.**
