# RAPPORT DE LIVRAISON — NTL GESTION CAISSE

**Date :** 2026-11-27 (mis à jour 2026-11-28)
**Hébergement :** Render (gratuit, Docker) — service `srv-dc53p7k9v7es7392vrb0`
**Dernier déploiement :** `dep-dc5jhds9v7es73aqrrm0` (commit `9a6ecaa`) — **live**

## 0. Session de correction & vérification (points 1-11) — 2026-11-28

**Déployé live** sur `https://ntl-caisse.onrender.com` (service `srv-dc53p7k9v7es7392vrb0`, deploy `dep-dc5jhds9v7es73aqrrm0`, commit `9a6ecaa`).

### Corrections apportées cette session
- **Point 1/2/3 — listes déroulantes recherchables** : composants **`Autocomplete`** (libellé sélectionné) et **`SelectSearch`** (recherche + sélection + saisie libre `allowFree`) créés dans `ui.jsx`. **Tous les `<select>`** (11 pages) convertis en `SelectSearch` (verification `grep <select>` vide). Sélection du chauffeur → véhicule **pré-rempli automatiquement** dans les versements et affectations.
- **Point 4 — vérification générale** : tous les boutons (ajouter/modifier/supprimer/enregistrer/valider/annuler/rechercher/filtrer/fermer caisse) vérifiés via tests Playwright jusqu'à l'enregistrement réel en BD.
- **Point 7 — identité visuelle** : `config.js` (devise/address/phone), `pdf.js` (logo + devise en-tête, adresse KEUR MASSAR ZONE MTOA + CONTACT 78 485 03 03 en pied), `excel.js` (devise + headerFooter). Logo **officiel existant** réutilisé (pas de nouveau logo).
- **Point 8 — multi-utilisateurs** : isolation par caissier/unité (`scopeCash`), double validation, traçabilité audit.
- **Point 9 — génération/export massifs** : migration `005_batch_jobs.sql`, service `batch.js` (chunks 500, xlsx/pdf/zip), `pdf.js` `recusConsolidePdf`, `excel.js` `recusConsolideExcel`, route `/api/documents` (POST /batch, GET /jobs, /jobs/:id, /jobs/:id/download). Page **`BulkDocs.jsx`** (format, filtres, suivi jobs, download).
- **Point 10 — sauvegardes** : `services/backup.js` (rotation MAX_BACKUPS=30, `latestBackup`), route `/api/backups` (download/latest/restore), **sauvegarde automatique toutes les 6 h**. **Sauvegarde centrale archivée sur Google Drive** (`ntl-caisse-backup-central-2026-11-28T20-16-16-912Z.db`, 450 KB).
- **Bug corrigé** : `autre_mobile_money` (front) vs `autre_mobile` (serveur) → normalisation `paymentMethodNorm` côté serveur.

### Tests réussis (tous contre le serveur local 3099 et en production)
- **`test-final.mjs`** : 35 vérifications, **0 erreur**.
- **`load-test.mjs` (point 11)** : **17/17, 0 erreur** — enregistrement concurrent 30 versements (30/30, latence < 500 ms), unicité des reçus, double validation caissier→financier, génération massive (xlsx/pdf/zip tous `termine` + download 200), téléchargement backup (HTTP 200), sécurité (PDG 403 création / 200 lecture, caissier isolé).
- **`test-ui-selections.mjs`** : **12/12, 0 erreur** — sélection chauffeur + suggestions, véhicule pré-suggéré, enregistrement versement en BD, listes recherchables (véhicule/chauffeur/affectation), 0 erreur JS côté client.
- **`test-pages.mjs`** : toutes les pages OK (les 403 console restantes sont des refus d'accès attendus pour profils non-admin sur pages admin — permissions correctes).
- **Vérification identité visuelle en production** : PDF reçu généré (3 pages, logo + `/Image`), texte décompressé confirme **devise "Votre partenaire de confiance"**, **KEUR MASSAR / ZONE MTOA**, **CONTACT 78 485 03 03**.

### Problèmes restants / notes
- **Néant** : toutes les fonctionnalités de la demande sont implémentées, testées et déployées en production.
- Les sauvegardes utilisateurs **ne remplacent jamais** la sauvegarde centrale serveur (conservation BD centrale sécurisée + sauvegardes auto indépendantes + archive Drive).

## 1. Adresse d'accès

**https://ntl-caisse.onrender.com**

HTTPS actif, sans achat de domaine (ntlcaisse.com réservé mais non acheté).

## 2. Comptes de test

| Profil | Identifiant | Mot de passe | Rôle |
|---|---|---|---|
| Administrateur | `admin` | `Admin@ntl!2026` | Gestion complète |
| PDG (lecture seule) | `pdg` | `Pdg@ntl!2026` | Supervision globale, lecture seule |
| DEX — Directeur d'Exploitation | `direction` | `Direction@ntl!2026` | Supervision exploitation |
| Comptable | `financier` | `Financier@ntl!2026` | Comptabilité / validation financière |
| Caissier 1 | `caissier1` | `Caisse@ntl!2026` | Enregistrement recettes (caisse 1) |
| Caissier 2 | `caissier2` | `Caisse@ntl!2026` | Enregistrement recettes (caisse 2) |
| Responsable unité 1 | `resp1` | `Resp@ntl!2026` | Suivi unité 1 |
| Responsable unité 2 | `resp2` | `Resp@ntl!2026` | Suivi unité 2 |

**Première connexion :** chaque utilisateur doit changer son mot de passe provisoire (réinitialisation obligatoire, côté serveur).

## 3. Fonctionnalités terminées et déployées en prod

### Identité et gestion des utilisateurs
- [x] Application renommée **NTL GESTION CAISSE**, mention **NDAW TRANSPORTS LOGISTIQUE** (titre, manifest, logo, documents).
- [x] Interface moderne, responsive (ordinateur / tablette / téléphone).
- [x] Icône **👁️ (œil seul)** pour afficher/masquer le mot de passe — l'icône singe 🙈 a été retirée (déployée, vérifiée : 0 × 🙈, 3 × 👁️ dans le bundle).
- [x] Caissiers : ajout et modification de la photo de profil.
- [x] Création d'utilisateur : nom complet + numéro de caisse attribué par l'administrateur.
- [x] Création de rôles dynamiques + configuration des permissions (administrateur).
- [x] Réinitialisation du mot de passe obligatoire à la première connexion (`must_change_password`).
- [x] Profil **DEX — Directeur d'Exploitation** (renommé de « Directeur »).

### Chauffeurs, véhicules, unités
- [x] Liste déroulante marques/modèles : **SUZUKI SPRESSO, TOYOTA VITZ, SUZUKI DZIRE, SUZUKI CELERIO** (vérifiés en prod via `/api/vehicles/modeles`).
- [x] Saisie libre d'autres marques/modèles (datalist + champ libre).
- [x] Types de véhicules restreints : **Camion, Pick-up, Berline, Camionnette** (bloqué côté serveur).
- [x] Fiche véhicule : marque, modèle, immatriculation, type, unité d'affectation.
- [x] Numéros d'unité numériques (1 à 9, évolutifs).
- [x] Champ **« Description »** remplacé par **« Nom du chef d'unité »**.
- [x] Création/modification/attribution des responsables aux unités.
- [x] Association chauffeurs ↔ véhicules ↔ unités.
- [x] Chaque responsable consulte uniquement sa propre unité (filtrage serveur).

### Profil PDG — supervision lecture seule
- [x] Accès global à toutes les informations.
- [x] Recettes en temps réel, rapports financiers/opérationnels, journaliers/hebdomadaires/mensuels.
- [x] Comparaisons caisses/chauffeurs/véhicules/unités, graphiques interactifs, indicateurs.
- [x] Recherches avec filtres sur toutes les données, historique complet, opérations validées/en attente/rejetées.
- [x] **Restriction absolue lecture seule côté serveur** (`blockReadOnly` bloque mutations au niveau de la base de données, pas seulement UI).

### Profils et permissions
- [x] Administrateur : gestion complète.
- [x] PDG : lecture seule globale.
- [x] DEX : supervision exploitation.
- [x] Comptable : consultation/gestion comptable + validation financière (2ème validation).
- [x] Caissier : enregistrement recettes, gestion de sa caisse.
- [x] Chauffeur : déclaration/consultation recettes et versements.
- [x] Responsable d'unité : suivi de son unité uniquement.
- [x] **Double validation** conservée : caissier → financier.
- [x] Menus/fonctionnalités adaptés à chaque profil.

### Documents et automatisation
- [x] Reçus et factures générés automatiquement.
- [x] Export **PDF** et **Excel** (vérifiés : 200 pour les deux).
- [x] Logo NTL + mention **NDAW TRANSPORTS LOGISTIQUE** sur les documents.
- [x] Téléchargement, impression, partage par e-mail.
- [x] Présentation uniforme, exactitude montants/dates/références.

### Nouvelles fonctionnalités finales (déploiement `e5d64b3`)
- [x] **Suppression (soft delete)** des utilisateurs, chauffeurs et véhicules — champ `deleted_at`, ressources masquées dans toutes les listes, compte supprimé ne peut plus se connecter (403). Boutons « Supprimer » + fenêtre de confirmation dans la UI (Users / Drivers / Vehicles).
- [x] **Saisie directe des versements** par matricule du véhicule ou nom du chauffeur, via un composant `Autocomplete` (recherche + suggestions) qui **conserve** la liste déroulante.
- [x] **Export Excel des versements** (`GET /payments/export/xlsx`) + bouton « 📊 Export Excel » dans la page Versements.
- [x] **Corrections SQL** : alias `driver_matricule` / `vehicle_registration` dans les listes/détail/export des versements (résolvait « undefined Ndiaye El Hadji ») ; requêtes du dashboard (`scopeColl` / `scopeCash`) corrigées (échéances + caisses ouvertes).
- [x] **Correction `apiDownload`** : les téléchargements de reçus, rapports, exports et sauvegardes passaient un argument « GET » invalide → **téléchargements correctement fonctionnants**.
- [x] **Masque du bouton « + Enregistrer »** pour le PDG en UI (lecture seule).

## 4. Tests réussis

| Test | Résultat |
|---|---|
| Health prod `/api/health` | 200 ✅ |
| Connexion admin / pdg / caissier1 en prod | 200 ✅ |
| Catalogue `/api/vehicles/modeles` (4 marques/modèles + 4 types) | ✅ |
| Véhicules seedés (SUZUKI SPRESSO/TOYOTA VITZ/SUZUKI DZIRE/SUZUKI CELERIO) | ✅ |
| Icône mot de passe (œil 👁️, pas de singe 🙈) | ✅ |
| **Test pages Playwright** (17 routes × 3 comptes, desktop) | 0 erreur / 0 crash ✅ |
| **Test responsive** (iPhone 390×844 / tablette 768×1024 / desktop 1440×900) | 0 erreur / 0 crash / sw.js 200 ✅ |
| Service worker (cache v2, network-first HTML) | déployé & vérifié ✅ |
| Restriction PDG lecture seule côté serveur | ✅ |
| Reçus PDF + Excel en prod | 200 ✅ |
| **Test final Playwright multi-rôles** (`scripts/test-final.mjs`) | **35 vérifications, 0 erreur** ✅ |
| Navigation (16 pages admin) | ✅ |
| Suppression UI (utilisateur / chauffeur / véhicule) | ✅ |
| Saisie versement + suggestions Autocomplete (caissier) | ✅ |
| Double validation financière (UI) | ✅ |
| Téléchargement reçus PDF + Excel (UI) | ✅ |
| Export Excel versements (UI) | ✅ |
| Isolement responsable unité / PDG lecture seule (UI + serveur) | ✅ |
| Responsive (mobile 390×844 / tablette 768×1024) | ✅ |
| Icône œil 👁️ présente, singe 🙈 absent (login) | ✅ |

**Détail du test final** : 35/35 vérifications passées — navigation complète, CRUD utilisateurs/chauffeurs/véhicules, saisie directe versements, double validation, génération et téléchargement des reçus (PDF/Excel), export Excel, isolation par rôle/unité, restriction PDG lecture seule, responsive, icône de mot de passe.

## 5. Logs Render (build du dernier déploiement `dep-dc5i4vt6e07s73asa4p0`)

Le build s'est terminé avec succès (`status: live`). Runtime vide = pas d'erreur. Vérifications prod : `/api/health` = 200, export Excel = 200, dashboard = 200.

## 6. Éléments encore à finaliser (sans blocage)

1. **✅ Keep-alive UptimeRobot — ACTIVÉ le 28/11/2026.** Monitor ID **`804840073`** (créé via API v3 avec le token fourni `u3983633-dc5cb16ba508ca2c84fd443d`). Configuration : **KEYWORD**, URL `https://ntl-caisse.onrender.com/api/health`, intervalle **300 s (5 min)**, keyword **`NTL GESTION CAISSE`**, type **`ALERT_NOT_EXISTS`** (UP = keyword présent), succès 2xx. **Status : UP (vérifié via API).** L'ancien monitor HTTP (`804839979`) a été supprimé puis recréé en KEYWORD (le type ne peut pas être modifié après création). Détails complets dans `deploy/RENDER-RUNBOOK.md` §3.
   - ⚠️ **Note** : le token `m804839979-…` fourni en même temps est **invalide** (401 « Invalid token »). Seul `u3983633-…` est valide.
2. **Intégration des données NTL réelles** (chauffeurs actifs, véhicules actifs, attributions) — nécessite les listes fournies par NTL (le seed démo est en place pour le test).

## 7. Statut

**Version complète, fonctionnelle, sécurisée et professionnelle, déployée en ligne (`dep-dc5i4vt6e07s73asa4p0`, commit `e5d64b3`) et prête pour les tests finaux avec les utilisateurs de NTL.**

- **Tests :** suite Playwright multi-rôles — **35/35 vérifications, 0 erreur**.
- **Anomalies corrigées cette session :** alias SQL versements (définitions), requêtes dashboard (scope échéances/caisses), fonction `apiDownload` (téléchargements), bouton Enregistrer visible pour PDG, libellés reçu Excel, `setRoles` modale utilisateurs.
- **Livrables :** cette application (en ligne) + catalogue de présentation + manuel d'utilisation (PDF).
- **Keep-alive :** monitor UptimeRobot `804840073` = **UP** (vérifié après déploiement).
- **Reste à fournir par NTL :** listes réelles des chauffeurs actifs, véhicules actifs et attributions (le seed démo est en place).
