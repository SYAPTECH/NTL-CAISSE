# NTL GESTION CAISSE — RAPPEL / SYNTHÈSE DE TRAVAIL
Date : 2026-11-30
Dépôt : `SYAPTECH/NTL-CAISSE` (branche `main`)
App prod : https://ntl-caisse.onrender.com

## 1. OBJECTIF GLOBAL (réalisé)
Gestion automatique et centralisée :
- **Identifiants** V (véhicule) / CH (chauffeur) / UN (unité) — pool centralisé.
- **Remplacements** de chauffeurs et véhicules avec **réutilisation possible** des matricules.
- **Montant de versement centralisé**, défini par l'administrateur et **synchronisé** sur tous les chauffeurs et véhicules.
- Historique conservé + audit.

## 2. FORMATS
- Véhicules : **V001…**
- Chauffeurs : **CH001…** (anciennement D001 — migré)
- Unités : **UN1…**

## 3. TABLES CLÉS (migration 007 + 008)
- `identifier_pool` : ressources d'identifiants (actif/disponible).
- `identifier_assignment_history` : historique des attributions.
- `replacement_records` : remplacements chauffeurs/véhicules.
- `payment_amount_settings` : montant officiel actif.
- `payment_amount_history` : historique des changements de montant.

## 4. ENDPOINTS ADMIN (`/api/admin`)
- `GET /identifiants[?type=]` — pool.
- `GET /identifiants/disponibles[?type=]` — disponibles pour réattribution.
- `POST /identifiants/liberer` — libère un identifiant.
- `POST /identifiants/reattribuer` — réattribue (nouveau ou reprise).
- `GET /remplacements` — historique des remplacements.
- `GET /montants` — montant actif.
- `PUT /montants {amount,note}` — définit le montant officiel (**synchronisé partout**).
- `GET /montants/historique` — historique des changements.
Écritures réservées admin/direction.

## 5. SYNCHRONISATION DU MONTANT (correction 659dc84)
**Comportement attendu (verifié) :**
1. L'admin définit un montant via `PUT /api/admin/montants`.
2. Ce montant est **propagé** à `drivers.daily_target_amount` et `vehicles.daily_target_amount` de **tous les chauffeurs/véhicules actifs** (transaction `setMontant`).
3. `resolveDailyTarget` (échéances journalières) prend le montant central en **dernier recours** (`payment_amount_settings`), puis `settings.global_daily_target`.
4. Les **créations** chauffeur/véhicule **sans montant explicite** reprennent le **montant central actif** (au lieu de 0).
5. Les **matricules fournis explicitement** à la création sont **enregistrés dans le pool** `identifier_pool` (validation d'unicité + historique).

## 6. LOIS DE MÉTIER (priorité du montant)
1. `daily_targets` (scope chauffeur)
2. `drivers.daily_target_amount`
3. `daily_targets` (scope véhicule)
4. `vehicles.daily_target_amount`
5. `payment_amount_settings` (montant central admin)
6. `settings.global_daily_target`
Les versements déjà enregistrés conservent le montant applicable au moment de leur validation (pas de modification rétroactive).

## 7. COMPTES DE TEST / PROD
- admin / `Admin@ntl!2026`
- direction / `Direction@ntl!2026`
- financier / `Financier@ntl!2026`
- caissier1 / `Caisse@ntl!2026`
- caissier2 / `Caisse@ntl!2026`
- resp1 / `Resp@ntl!2026`
- resp2 / `Resp@ntl!2026`
- pdg / `Pdg@ntl!2026`

## 8. COMMANDS LOCAL
```bash
# Serveur local
DB_FILE=./data/ntl-caisse.test.db PORT=3000 node server/src/index.js
# Seed (après suppression de la base de test)
DB_FILE=./data/ntl-caisse.test.db node server/src/seed/seed.js
# Tests fonctionnels
BASE=http://127.0.0.1:3000/api node scripts/run-tests.js
```

## 9. TESTS RÉALISÉS (2026-11-30)
- **Tests fonctionnels : 78/78 réussis.**
- **Test synchronisation montant : 14/14 réussis** (propagation aux chauffeurs/véhicules, historique, création avec montant central, attribution matricules dans le pool).

## 10. HISTORIQUE DES COMMITS (main)
- `f9d8d9e` — enveloppe identifiants/remplacements/montants
- `39e31c9` — migration 008 (conversion D→CH, codes→UN, pool, montant 30000)
- `1860e36` — champ `version` dans `/api/health`
- `1f7f33f` — variable `APP_VERSION` render.yaml
- `371a7d3` — ARG BUILD_VERSION Dockerfile
- `2e9a169` — correction LABEL Dockerfile (déployé prod)
- **`659dc84`** — **synchronisation montant versement** (ce commit est à déployer en prod)

## 11. ACTION RESTANTE (PROD)
Le commit `659dc84` (synchronisation du montant) est poussé sur GitHub mais **pas encore déployé en prod**.
**Lancer un `manual deploy`** sur le service `ntl-caisse` (`dep-dc66g4c9v7es73cs8drg`) dans le dashboard Render.

## 12. À VERIFIER EN PROD APRÈS DÉPLOI
- `/api/health` → `version: "1.1.0"`
- `PUT /api/admin/montants {amount:35000}` → les chauffeurs/véhicules actifs passent à 35000
- Création chauffeur sans montant → prend 35000
- Création véhicule sans montant → prend 35000
- `/api/admin/identifiants` → pool complet (CH/UN/V actifs + libérés)
- `/api/admin/remplacements` → répond
- `/api/admin/montants/historique` → historique des changements
