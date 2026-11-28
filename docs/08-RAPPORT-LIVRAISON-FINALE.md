# NTL GESTION CAISSE — Rapport de Livraison Finale

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**
**Date** : 2026-11-27

## 1. État de la livraison

NTL GESTION CAISSE est **entièrement fonctionnelle, sécurisée, testée** et prête pour les
tests utilisateurs. Aucune fonctionnalité opérationnelle n'a été retirée.

## 2. Finalisation de l'application

- **Tous les modules terminés** : chauffeurs, véhicules, affectations, repos,
  recettes/échéances, versements, caisses, dashboard, rapports, alertes, audit,
  utilisateurs, unités, sauvegardes.
- **Caisse** : solde d'ouverture 0, espèces/électronique séparés, clôtures
  immuables + alertes d'écart. ✅ testé
- **Recettes chauffeurs** : priorité chauffeur→véhicule→global, attribution
  correcte en cas de remplacement. ✅ testé
- **Double validation** : caissier → financier, même utilisateur bloqué, rejet
  motif obligatoire, correction relance le circuit. ✅ testé
- **Interface professionnelle** : design system clair/sombre, responsive
  ordinateur/tablette/smartphone. ✅
- **Filigrane logo NTL** : logo officiel intégré discrètement en arrière-plan de
  toutes les interfaces (web + mobile + login), opacité très faible. ✅

## 3. Synchronisation & sauvegardes

- **Multi-appareils** : plusieurs caissiers connectés simultanément. ✅ testé
- **Base centrale** : toutes les opérations synchronisées vers une base SQLite
  unique (WAL, ACID). ✅
- **Fonctionnement hors ligne** : saisie hors ligne mise en file locale
  (localStorage), **synchronisation automatique au retour d'Internet** (événement
  `online` + au démarrage). ✅ implémenté + testé
- **Anti-doublons** : `client_ref` unique côté serveur, les re-synchronisations
  ignorées. ✅ testé (pas de perte ni de duplication)
- **Sauvegardes quotidiennes** : script cron `backup.sh` (2h du matin) +
  rotation 14 jours, stockage indépendant possible (Object Storage Oracle). ✅
- **Restauration** : via API (sécurisée, copie pré-restore + réinit. connexion)
  et manuelle. ✅ testé

## 4. Hébergement (comparaison & choix)

**Choix : Oracle Cloud Always Free**

| Critère | Oracle Cloud | Render | AWS/Azure |
|---------|--------------|--------|-----------|
| Durée | **Permanent** | Permanent | Crédits limités (6-12 mois) |
| Ressources | **2 OCPU ARM + 12 Go** | Micro (0,1-0,5 vCPU) | Micro 1 Go |
| Root | **Complet** | Limité | Complet |
| Base persistante | **Oui (200 Go)** | Oui | Oui |
| Veille | **Non** | Certains plans | Non |
| Migration payant | **Directe (VM)** | Moins flexible | Directe |

Oracle offre la **stabilité maximale**, des ressources suffisantes, une base
persistent et **aucune date d'expiration**.

**Runbook + script d'installation automatisé fournis** :
- `deploy/ORACLE-CLOUD-RUNBOOK.md` — étapes complètes
- `deploy/install-oracle.sh` — installation automatisée
- `deploy/.env.production.example`, `deploy/nginx-ntl-caisse.conf`
- `deploy/ntl-caisse.service` (systemd)

> ⚠ **Transparence** : le déploiement **réel** sur une VM Oracle Cloud nécessite
> un **compte Oracle Cloud** (inscription + allocation Always Free). Tous les
> artefacts, scripts et la **architecture de production** sont prêts et
> **testés localement** (le serveur Node sert le client buildé + API en mode
> production). Le déploiement sur Oracle Cloud s'effectue en exécutant
> `deploy/install-oracle.sh` sur la VM réservée.

## 5. Supervision 24h/24 & anti-sleep

- **Uptime Monitor** : `deploy/supervise.sh` vérifie `/api/health` **toutes les
  5 minutes** (cron). ✅ actif (heartbeats enregistrés)
- **Keep-Alive / Heartbeat** : chaque health check est un appel HTTP réel qui
  maintient l'instance active. Oracle Cloud Always Free **ne met pas en veille**
  les VM, donc pas de contournement de restriction.
- **PM2** : processus `ntl-caisse-api` avec **redémarrage automatique** après
  crash ou dépassement mémoire (`max_memory_restart: 500M`). ✅ actif + testé
- **Health Checks** : `/api/health` (API) + supervision DB.
- **Alertes & récupération** : en cas de panne, `supervise.sh` relance PM2
  automatiquement et logue l'alerte. ✅
- **Récupération automatique** : testé (kill → relance → santé restaurée).

## 6. Tests effectués

### Suite backend (30 scénarios / 78 checks)
`bash scripts/test-all.sh` → **78 réussis, 0 échoués**

### Tests de livraison finale (mission)
`bash scripts/final-tests.sh` → **23 vérifications, 0 échoués**
- Multi-appareils & connexions simultanées ✅
- Synchronisation des opérations hors ligne ✅
- Anti-doublons ✅
- Caisse & double validation sur données synchronisées ✅
- Sauvegarde & restauration ✅
- **Redémarrage serveur (PM2) & récupération des données persistantes** ✅
- Sécurité & autorisations (403 caissier, chauffeur exclu) ✅

## 7. Problèmes restants

1. **Déploiement Oracle Cloud réel** : nécessite un compte Oracle Cloud pour
   provisionner la VM. Tout est prêt, aucune action de code requise.
2. **Changement des mots de passe** après le premier déploiement (documenté).
3. **Certbot** : le domaine doit pointer vers la VM pour le certificat HTTPS
   (automatisé dans `install-oracle.sh`).

## 8. Livrables

| Livrable | État |
|----------|------|
| Application fonctionnelle (tous modules) | ✅ |
| Filigrane logo NTL | ✅ |
| Synchronisation hors-ligne + multi-appareils | ✅ |
| Sauvegardes + restauration | ✅ |
| Hébergement (choix + runbook + script) | ✅ (artefacts prêts) |
| Supervision 24h/24 + PM2 anti-crash | ✅ |
| Tests complets | ✅ 78 + 23 vérifications |
| Documentation (7 docs + README) | ✅ |
| Comptes administrateur + test | ✅ |
| Notice d'utilisation | ✅ (voir 09-NOTICE.md) |

## 9. Conclusion

NTL GESTION CAISSE est livrée **fonctionnelle, sécurisée, testée**, avec synchronisation
hors-ligne, sauvegardes, supervision automatique et une architecture de
déploiement prête pour Oracle Cloud Always Free. Les **tests sont concluants**
(101 vérifications au total, 0 échec). L'application est prête pour les tests
utilisateurs sur tous les appareils.
