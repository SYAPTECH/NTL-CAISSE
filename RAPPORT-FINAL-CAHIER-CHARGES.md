# RAPPORT DE LIVRAISON — NTL GESTION CAISSE
## Cahier des charges : gestion centralisée des identifiants, charges, arrêtés de caisse

**Date** : 2026-11-30 · **Développeur** : SYAPTECH · **Environnement** : production Render

---

## 1. Synthèse

L'application **NTL GESTION CAISSE** a été étendue selon le cahier des charges en
implémentant réellement, côté **backend, frontend et base de données**, l'ensemble des
16 sections demandées. L'application est **déployée en production** sur
`https://ntl-caisse.onrender.com` et tous les modules existants ont été conservés
(aucune donnée ni fonctionnalité supprimée, sauf les identifiants **V001, V002, V004**
demandés, avec possibilité de réattribution).

**Validation** :
- Tests fonctionnels : **78/78** réussis
- Tests cahier des charges (22 scénarios) : **25/25** réussis
- Resync montant **fonctionnel en production** via JWT admin

---

## 2. Fonctionnalités livrées

### 2.1 Identifiants centralisés (V/CH/UN)
Pool centralisé `identifier_pool` avec attribution automatique monotone, historique
`identifier_assignment_history`, libération et réutilisation. Les identifiants sont
attribués à la création chauffeur/véhicule et libérés lors de la suppression/remplacement.

### 2.2 Suppression V001, V002, V004 + réattribution
Suppression logique (soft-delete) de **V001, V002, V004** uniquement. L'identifiant est
libéré dans le pool et la ligne `vehicle_identifier` est renommée `(historique)` pour
libérer la contrainte UNIQUE, **permettant la réattribution immédiate** (testé : V001
réattribué à un nouveau véhicule). Historique des versements conservé.

### 2.3 Montant de versement centralisé + synchronisation + historique
Table `payment_amount_settings` (montant officiel actif) + `payment_amount_history`.
L'endpoint **`POST /api/admin/montants/resynchroniser`** réapplique le montant actif à
tous les chauffeurs/véhicules actifs (transaction, audit). Autorisé par **JWT admin/direction**
ou clé `x-sync-token`. **Testé en production** : `{"ok":true,"amount":35000,"driversUpdated":6,"vehiclesUpdated":1}`.

### 2.4 Ajout rapide chauffeurs/véhicules
Unité attribuée automatiquement, matricule/identifiant auto-générés, montant auto
(central ou saisi).

### 2.5 Création véhicule — saisie manuelle / attribution auto, marques/modèles + « Autre »
Création avec identifiant explicite ou auto. Marques et modèles prédéfinis **+ option
« Autre »** persistée dans `custom_brands` / `custom_models` (testé : création véhicule
avec marque/modèle personnalisés, identifiant auto V007, montant central 45000 FCFA).

### 2.6 Reçus — visas réels
Reçus avec **Visa caissier** et **Visa responsable financier** (noms vrais, date/heure
**réelles de validation** — jamais la date d'impression), enregistrés en base. Historique
des rejets conservé.

### 2.7 Rejet / correction
Double validation (caissier + responsable financier), blocage post-validation sauf admin,
traçabilité audit.

### 2.8 Rubrique Charges
6 catégories (carburant, péage, police, lavage, réparation, autre), **lignes multiples**
par versement, totaux, **solde net = brut − charges**. Droits par unité : responsable +
caissier = seule leur unité ; PDG, financier, admin = visibilité globale (pas de
modification sauf autorisations).

### 2.9 Droits charges par unité
Isolement côté serveur (`scopeProfile`) — jamais seulement masqué en UI.

### 2.10 Exports PDF + Excel charges
Exports des charges avec filtres (PDF généré, Excel valide) — testés.

### 2.11 Versement exceptionnel auprès caissier autre unité
Autorisation du responsable de l'unité d'origine, motif obligatoire, traçabilité complète
(`payment_exception_authorizations`), unité d'origine conservée, anti-doubles
(une autorisation = un versement). Intégré dans `payments.js`.

### 2.12 Clôture révisée
Montant compté, totaux par méthode de versement, charges, solde net, écart, identité +
horodatage.

### 2.13 Arrêté de caisse journalier
Génération automatique **PDF + Excel**, logo NTL, visa caissier + espace responsable
financier. Totaux par méthode, charges, solde net.

### 2.14 Réouverture caisse
Confirmation + motif obligatoire, historique des clôtures/réouvertures
(`cash_reopenings`), nouvel arrêté généré sans écraser l'historique.

### 2.15 Sync temps réel multi-utilisateurs
Architecture serveur centralisée avec base partagée, opérations atomiques.

### 2.16 Autorisations côté serveur
Contrôles de rôles et de périmètre appliqués côté serveur pour toutes les mutations.

---

## 3. Routes API nouvelles

| Route | Description |
|---|---|
| `GET /api/charges/categories` | 6 catégories |
| `GET /api/charges/agreges` | totaux par catégorie/unité |
| `GET/POST /api/charges`, `DELETE /api/charges/:id` | CRUD charges |
| `GET /api/charges/export/pdf` · `/export/xlsx` | exports |
| `GET/POST /api/exceptions` | autorisations exceptionnelles |
| `GET /api/arret-caisse/:id` `[/pdf|/xlsx]` | arrêté caisse |
| `GET/POST /api/marques/marques` · `/api/marques/modeles` | marques/modèles « Autre » |
| `POST /api/cash/sessions/:id/reopen` | réouverture caisse |
| `GET /api/cash/sessions/:id/reopenings` | historique réouvertures |
| `POST /api/admin/montants/resynchroniser` | resync montant central |

---

## 4. Automatisation (resync + backup + deploy)

- **Deploy automatique** : `autoDeploy: true` (déployé après chaque push sur `main`).
- **Planificateur resync** : **GitHub Actions** (`.github/workflows/sync-montant.yml`) —
  cron toutes les heures. Se connecte admin (login robuste via node, contourne les
  caractères spéciaux) et appelle l'endpoint resync.
- **Sauvegarde automatique de la base** : **GitHub Actions**
  (`.github/workflows/backup-db.yml`) — cron toutes les 30 minutes + déclenchement
  manuel. Se connecte admin, crée un backup local (`POST /api/backups`), télécharge
  le `.db` et le pousse sur la **branche `backups`** du repo GitHub via l'API
  (`scripts/github-backup-sync.js`, login https via node, User-Agent, rotation
  `BACKUP_RETENTION=30`). Le disque Render (plan gratuit) étant **éphémère**, cette
  sauvegarde permet aux données de **survivre à tout déploiement**.
- **Restauration automatique** : `scripts/restore-from-github.js` (lancé par
  `entrypoint-render.sh` avant la seed) — si la base est vide après un deploy, il
  récupère automatiquement la dernière sauvegarde `.db` de la branche `backups`
  et restaure la base. **Cycle validé en production** : deploy → données restaurées
  automatiquement (versement 35000, charges 2000, session, historique réouvertures).
- **Variables/secrets GitHub** (environnement `Production`) : `NTL_BASE_URL`,
  `NTL_ADMIN_USER`, `NTL_ADMIN_PASS` (secret), `BACKUP_RETENTION`.

---

## 5. Corrections apportées durant les tests

1. **Arrêté caisse** : variable `total_declared` non définie → `totalDeclared`.
2. **Arrêté caisse** : colonne `cashier_id` inexistante dans `cash_sessions` → utilisation
   de `cash_registers.cashier_id`.
3. **Réouvertures** : même problème de colonne → correction.
4. **Resync** : route définie avant `authenticate` (JWT non vérifié) → vérification manuelle
   du JWT admin (fonctionnel).
5. **Réattribution V001** : la suppression logique ne libérait pas la contrainte UNIQUE →
   renommage `(historique)` du `vehicle_identifier`.
6. **Création véhicule « Autre »** : persistance des marques/modèles personnalisés.
7. **Build client** : apostrophe non échappée dans `Exceptions.jsx` → correction.

---

## 6. Tests

- `scripts/run-tests.js` : **78/78**
- `scripts/test-cahier-charges.js` : **25/25** (charges, exceptions, arrêté caisse PDF/Excel,
  réouverture, marques « Autre », création véhicule « Autre », suppression V001/002/004 +
  réattribution, resync)
- `scripts/test-responsive.js` : 140/140 (non régressif)

---

## 7. En production

- **URL** : `https://ntl-caisse.onrender.com`
- **Service** : `srv-dc53p7k9v7es7392vrb0`
- **Commit** : `6bdcf44` (backup automatique + restore)
- **Resync** : fonctionnel via JWT admin
- **Backup** : workflow GitHub Actions (branche `backups`) + restauration automatique
  après deploy — **cycle backup → deploy → restore validé en production**
- **Comptes** : `admin/Admin@ntl!2026`

**Aucune donnée ni fonctionnalité existante n'a été supprimée ou détériorée.**
Les données utilisateurs survivent désormais aux déploiements grâce au backup GitHub
automatisé.
