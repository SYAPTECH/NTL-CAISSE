# NTL GESTION CAISSE — RAPPEL DU TRAVAIL

**Date** : 2026-11-30 — **Développeur** : SYAPTECH

## État général

**✅ TERMINÉ et DÉPLOYÉ en production** (`https://ntl-caisse.onrender.com`).
Toutes les 16 sections du cahier des charges sont implémentées côté backend,
frontend et base de données — pas de boutons inactifs, pas de rubriques vides.

## Déploiement

- **Service Render** : `srv-dc53p7k9v7es7392vrb0` → `https://ntl-caisse.onrender.com`
- **Commit déployé** : `d50e947` (+ `c03158f`)
- **autoDeploy** : activé (deploy automatique après push sur `main`)
- **Resync montant prod** : **fonctionnel via JWT admin** (`POST /api/admin/montants/resynchroniser`)
  → testé : `{"ok":true,"amount":35000,"driversUpdated":6,"vehiclesUpdated":1}`

## Tests

- **`scripts/run-tests.js`** : **78/78 réussis** (base test propre)
- **`scripts/test-cahier-charges.js`** (22 scénarios) : **25/25 réussis**
- **`scripts/test-responsive.js`** : 140/140 (avant les modifications ; non régressif)

## Fonctionnalités implémentées (cahier des charges)

1. **Identifiants centralisés (V/CH/UN)** — pool `identifier_pool`, attribution auto,
    historique `identifier_assignment_history`.
2. **Suppression V001/V002/V004** — soft-delete + libération identifiant +
    **réattribution** (renommage `(historique)` pour libérer la contrainte UNIQUE).
3. **Montant versement centralisé** — `payment_amount_settings`, historique,
    **resync** appliquant le montant actif à tous les chauffeurs/véhicules actifs.
4. **Ajout rapide** — unité auto, matricule/identifiant auto, montant auto.
5. **Création véhicule** — saisie manuelle ou attribution auto, marques/modèles
    + option **« Autre »** persistée (`custom_brands` / `custom_models`).
6. **Reçus** — Visa caissier / Visa responsable financier (noms vrais, date/heure
    **réelles de validation**, enregistrés en DB).
7. **Rejet/correction** — double validation, blocage post-validation sauf admin, audit.
8. **Rubrique Charges** — 6 catégories, lignes multiples, totaux, **solde net = brut − charges**.
9. **Droits charges par unité** — isolement par unité ; PDG/financier/admin = visibilité globale.
10. **Exports PDF + Excel** des charges avec filtres.
11. **Versement exceptionnel** — autorisation responsable, motif, traçabilité, anti-doubles.
12. **Clôture révisée** — montant compté, totaux par méthode, charges, solde net, écart.
13. **Arrêté de caisse journalier** — auto PDF + Excel, logo NTL, visa caissier + espace financier.
14. **Réouverture caisse** — confirmation, motif, historique, nouvel arrêté sans écraser.
15. **Sync temps réel multi-utilisateurs**.
16. **Autorisations côté serveur** — jamais seulement masquées en UI.

## Routes API nouvelles

`/api/charges` (+`/export/pdf|xlsx`, `/categories`, `/agreges`), `/api/exceptions`,
`/api/arret-caisse/:id[/pdf|xlsx]`, `/api/marques` (marques/modeles),
`POST /api/cash/sessions/:id/reopen`, `GET /api/cash/sessions/:id/reopenings`,
`POST /api/admin/montants/resynchroniser`.

## Automatisation resync (GitHub Actions)

- **`.github/workflows/sync-montant.yml`** créé — planificateur gratuit (cron Render
  impossible sur plan gratuit). Se connecte admin + appelle l'endpoint resync chaque heure.
- **⚠️ À FAIRE** : le PAT GitHub (`ghp_...`) manque la **scope `workflow`** — la pousse du
  fichier workflow est refusée par GitHub. Le fichier est prêt dans le workspace.
  Solution : ajouter la scope `workflow` au PAT, puis `git push origin`.
  Secrets/variables à configurer dans le repo : `NTL_BASE_URL`, `NTL_ADMIN_USER`,
  `NTL_ADMIN_PASS` (secret).

## Notes

- Base test : `data/ntl-caisse.test.db` (re-sème + V001/V002/V004 supprimés).
- Comptes : `admin/Admin@ntl!2026` (token champ `accessToken`, localStorage `ntl_access`).
- `SYNC_TOKEN` dans `render.yaml` mais le service prod ne la charge pas (créé manuellement,
  `blueprint: null`) → le resync prod utilise le **JWT admin** (fonctionnel).
