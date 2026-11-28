# NTL GESTION CAISSE

**Application de gestion financière et opérationnelle** pour **NDAW TRANSPORTS LOGISTIQUE (NTL)**.

**Développé par SYAPTECH** — application réelle, opérationnelle, sécurisée, déployable
(pas une démonstration).

## Synthèse

NTL GESTION CAISSE gère les recettes des chauffeurs, les caisses individuelles, la
**double validation obligatoire** des versements, les affectations/remplacements
de véhicules, les jours de repos, les objectifs de recettes, le tableau de
bord de direction, les rapports (PDF/Excel) et un journal d'audit immuable.

- **Frontend** : React + Vite (PWA installable sur Android/iPhone, offline)
- **Backend** : Node.js + Express (REST, JWT, permissions côté serveur)
- **Base** : SQLite (WAL, FK, ACID) — adaptation documentée de PostgreSQL
- **Export** : pdfkit (PDF), exceljs (Excel)
- **Sécurité** : bcrypt, helmet, rate-limit, audit, HTTPS (nginx)

## Documentation

| Document | Contenu |
|----------|---------|
| [01 - Documentation technique](docs/01-DOCUMENTATION-TECHNIQUE.md) | Architecture, stack, schéma, API, règles métier |
| [02 - Manuel utilisateur](docs/02-MANUEL-UTILISATEUR.md) | Utilisation par rôle, tous les modules |
| [03 - Guide d'installation](docs/03-GUIDE-INSTALLATION.md) | Installer sur un serveur Linux, HTTPS |
| [04 - Sauvegarde & restauration](docs/04-SAUVEGARDE-RESTAURATION.md) | Procédures backup/restore |
| [05 - Rapport de test](docs/05-RAPPORT-DE-TEST.md) | 30 scénarios, 78 vérifications, 100 % réussis |
| [06 - Fonctionnalités testées](docs/06-LISTE-FONCTIONALITES-TESTEES.md) | Checklist complète |
| [07 - Formation utilisateurs](docs/07-FORMATION-UTILISATEURS.md) | Guide par profil |
| [08 - Rapport de livraison finale](docs/08-RAPPORT-LIVRAISON-FINALE.md) | Mission finale : sync, hébergement, supervision |
| [09 - Notice courte](docs/09-NOTICE.md) | Accès, identifiants, points clés |

## Capacités clés (mission finale)

- **Filigrane logo NTL** discret sur toutes les interfaces (web, mobile, login)
- **Synchronisation hors-ligne** : saisie en file + sync automatique au retour
  d'Internet, anti-doublons, multi-appareils simultanés
- **Sauvegardes quotidiennes** automatiques + restauration sécurisée
- **Supervision 24h/24** : health check toutes les 5 min + **PM2** (redémarrage
  auto anti-crash) + heartbeat
- **Hébergement** : architecture prête pour **Oracle Cloud Always Free**
  (runbook + script d'installation automatisé)

## Déploiement

Artefacts dans `deploy/` :

| Fichier | Rôle |
|---------|------|
| [`.env.production.example`](deploy/.env.production.example) | Variables/secrets de production |
| [`nginx-ntl-caisse.conf`](deploy/nginx-ntl-caisse.conf) | Reverse proxy HTTPS (Let's Encrypt) |
| [`ntl-caisse.service`](deploy/ntl-caisse.service) | Service systemd |
| [`pm2-ecosystem.config.js`](deploy/pm2-ecosystem.config.js) | PM2 (redémarrage auto anti-crash) |
| [`deploy.sh`](deploy/deploy.sh) | Script de déploiement automatisé |
| [`supervise.sh`](deploy/supervise.sh) | Supervision 24h/24 (health check 5 min) |
| [`backup.sh`](deploy/backup.sh) | Sauvegarde + rotation |
| [`install-oracle.sh`](deploy/install-oracle.sh) | Installation automatisée Oracle Cloud |
| [`ORACLE-CLOUD-RUNBOOK.md`](deploy/ORACLE-CLOUD-RUNBOOK.md) | Guide déploiement Oracle Cloud |

Voir [Guide d'installation](docs/03-GUIDE-INSTALLATION.md) et
[Runbook Oracle Cloud](deploy/ORACLE-CLOUD-RUNBOOK.md).

## Démarrage rapide (développement)

```bash
# 1. Backend
cd server && npm install
npm run seed          # base de production
npm start             # → http://localhost:3000

# 2. Frontend
cd client && npm install
npm run dev           # → http://localhost:5173 (proxy /api → 3000)

# 3. Tests
bash scripts/test-all.sh   # → 78 réussis, 0 échoués
```

## Comptes

| Rôle | Identifiant | Mot de passe |
|------|-------------|--------------|
| Administrateur | `admin` | `Admin@ntl!2026` |
| Direction | `direction` | `Direction@ntl!2026` |
| Financier | `financier` | `Financier@ntl!2026` |
| Caissier | `caissier1` / `caissier2` | `Caisse@ntl!2026` |
| Responsable unité | `resp1` / `resp2` | `Resp@ntl!2026` |

⚠ Changer les mots de passe après le premier déploiement.
**Les chauffeurs n'ont aucun accès.**

## Séparation démo / production

- **Prod** : `data/ntl-caisse.db`
- **Démo** : `data/ntl-caisse.demo.db` → `DB_FILE=./data/ntl-caisse.demo.db npm run seed:demo`

## Règles métier critiques (implémentées)

1. **Double validation** : un versement est comptabilisé définitivement une
   seule fois, après la validation caissier + la validation financière.
2. **Caisse** : solde d'ouverture 0 (ne masque jamais les mouvements antérieurs) ;
   cash et électronique strictement séparés ; clôtures immuables.
3. **Remplacement** : attribution correcte de la recette quand deux chauffeurs
   partagent un véhicule le même jour.

## Licence / crédits

© SYAPTECH — pour NDAW TRANSPORTS LOGISTIQUE.
