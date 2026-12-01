# RAPPORT FINAL D'AUDIT COMPLET — NTL GESTION CAISSE

**Date de l'audit :** 2026-12-01
**Application :** NTL GESTION CAISSE — https://ntl-caisse.onrender.com
**Cahier des charges audité :** « PROMPT GÉNÉRAL – MODIFICATIONS, AMÉLIORATIONS ET FINALISATION » (16 sections)
**Méthode :** Tests réels bout en bout (front, back, BDD, permissions, calculs, notifications, synchronisation, PDF/Excel) sur serveur de test (port 3000) **et** production. **Aucun résultat simulé.**

---

## 1. TABLEAU DE STATU DE L'AUDIT (16 sections)

| Numéro | Fonctionnalité | État avant audit | Test effectué | Résultat | Correction | État final |
|---|---|---|---|---|---|---|
| 1 | Suppression + réattribution V001/V002/V004 (soft-delete, libération identifiant, historique) | CONFORME | Suppression 3 véhicules, vérification pool, réattribution V001, historique BDD | ✅ Renaming « (historique) », V001 libéré + réattribué (Renault Premier), historique tracé | Aucune | **CONFORME** |
| 2 | Synchronisation automatique du montant obligatoire (auto-application à la création, historique) | CONFORME | Resync admin, création chauffeur → montant auto-appliqué, historique changements | ✅ Montant actif (30000) auto-appliqué au nouveau chauffeur, historique `payment_amount_history` (old/new/auteur/date) | Aucune | **CONFORME** |
| 3 | Ajout rapide chauffeurs/véhicules par responsable d'unité (unité auto, matricule/identifiant auto) | CONFORME | Création chauffeur + véhicule par resp1, refus caissier (403) | ✅ Chauffeur créé (matricule auto), véhicule créé (identifiant auto), caissier bloqué | Aucune | **CONFORME** |
| 4 | Marques/modèles personnalisés « Autre » (persistés) | CONFORME | Création marque/modèle personnalisé, persistance BDD | ✅ Marque + modèle personnalisés persistés (custom_brands/custom_models) | Aucune | **CONFORME** |
| 5 | Reçus + visas (date/heure réelles) + **libellé « Méthode de versement »** | **À CORRIGER** | Création versement, visas, reçus PDF, vérification libellé | ❌ **Libellé « Méthode d'enregistrement du versement » encore présent** dans reçus/exports/front | Remplacement libellé → **« Méthode de versement** » dans tous les fichiers (reçus PDF/Excel, exports, front) | **CORRIGÉ ET TESTÉ** |
| 6 | Rejet/correction — double validation, notification caissier, régularisation admin | **À CORRIGER** | Rejet → notification, correction, double validation, régularisation admin | ❌ **Aucune notification de rejet au caissier** | Création alerte `versement_rejete` + appel dans route `reject` ; régularisation admin tracée | **CORRIGÉ ET TESTÉ** |
| 7 | Rubrique Charges (6 catégories, lignes multiples, totaux, solde net, suppression de ligne) | **À CORRIGER** | Ajout 2 charges, suppression de ligne, total agrégé, solde net, isolation unité, exports PDF/Excel | ❌ **Exports PDF/Excel charges → HTTP 500** (bug SQL `c.unit_id`) | Tri `c.unit_id` → `p.unit_id` dans `charges.lister` | **CORRIGÉ ET TESTÉ** |
| 8 | Versement exceptionnel (autorisation responsable, anti-doubles, traçabilité) | CONFORME | Création autorisation, isolation unité (resp2 bloqué), utilisation, anti-double | ✅ Autorisation créée + utilisée, resp2 bloqué, traçabilité complète | Aucune | **CONFORME** |
| 9 | Clôture révisée (montant compté, totaux par méthode, écart, alerte) | CONFORME | Ouverture + clôture, double clôture (409), écart, alerte | ✅ Clôture OK, double bloquée, écart calculé, alerte créée | Aucune | **CONFORME** |
| 10 | Arrêté de caisse journalier (PDF + Excel, logo NTL, visas, totaux) | CONFORME | Génération arrêté JSON/PDF/Excel | ✅ PDF 200 (2 pages), Excel 200, logo + visas présents | Aucune | **CONFORME** |
| 11 | Réouverture caisse (confirmation, motif, historique, nouvel arrêté) | CONFORME | Réouverture avec motif, historique réouvertures, nouvelle clôture | ✅ Réouverture OK, historique conservé, nouvelle clôture sans écrasement | Aucune | **CONFORME** |
| 12 | Historique / traçabilité (audit) | CONFORME | Vérification audit_logs | ✅ Toutes actions tracées | Aucune | **CONFORME** |
| 13 | Autorisations côté serveur (PDG lecture seule, régularisation admin tracée) | CONFORME | PDG lecture (200) / mutations (403), régularisation admin | ✅ PDG bloqué sur mutations, régularisation admin avec audit | Aucune | **CONFORME** |
| 14 | Sync temps réel multi-utilisateurs + isolement unité | CONFORME | Versement unité 1, caissier2 bloqué, resp1 voit | ✅ Isolement unité confirmé | Aucune | **CONFORME** |
| 15 | Notifications / alertes (écarts caisse, validation, **rejet**, **exception remplacement**) | **À CORRIGER** | Vérification notifications (chemin `/api/alerts`) | ❌ Notification « paiement électronique » affichait « (undefined) » ; **pas de notification au caissier de remplacement** | Ajout `payment_method` dans `pendingRow` ; création alerte `autorisation_versement_exceptionnel` + visibilité pour caissier de remplacement | **CORRIGÉ ET TESTÉ** |
| 16 | Connexions simultanées + changement d'affectation + situations anormales | CONFORME | 30 logins parallèles, changement d'affectation chauffeur↔véhicule, anti-double | ✅ 30/30 logins OK, affectation + fermeture + historique OK, anti-double OK | Aucune | **CONFORME** |

**Bilan :** 13 **CONFORME**, 3 **CORRIGÉ ET TESTÉ**, 0 NON IMPLÉMENTÉ, 0 NON TESTÉ.

---

## 2. PROBLÈMES IDENTIFIÉS ET CORRECTIONS (5)

1. **Exports PDF/Excel des Charges → HTTP 500** (section 7)
   - **Cause :** dans `server/src/services/charges.js`, le filtre d'unité utilisait `c.unit_id`, mais l'alias de la table `payment_charges` est `ch` (colonne inexistante). SQL `no such column: c.unit_id`.
   - **Correction :** `where.push('c.unit_id = ?')` → `where.push('p.unit_id = ?')`. **Vérifié en prod :** exports charges PDF/Excel → HTTP 200.

2. **Notification « paiement électronique » affichait « (undefined) »** (section 15)
   - **Cause :** dans `server/src/routes/payments.js`, l'objet `pendingRow` n'incluait pas `payment_method`.
   - **Correction :** ajout de `payment_method: paymentMethodNorm`. **Vérifié :** affiche « (wave) ».

3. **Rotation des backups éliminait les sauvegardes régulières** (détecté via test 30c)
   - **Cause :** `rotateBackups` triait **alphabétiquement** ; les `ntl-caisse-*` étant avant `pre-restore-*`, éliminés en premier.
   - **Correction :** tri par **date** (`mtimeMs`). **Vérifié :** backup + restauration fonctionnels (test 30c passe).

4. **Libellé « Méthode d'enregistrement du versement »** (section 5)
   - **Cause :** le document exige le libellé **« Méthode de versement »** ; l'ancien libellé restait dans reçus PDF/Excel, exports et front.
   - **Correction :** remplacement dans `payments.js`, `reports.js`, `excel.js`, `pdf.js`, `Payments.jsx`, `Cash.jsx`, `api.js`. **Vérifié en prod :** reçu PDF affiche « Méthode de versement », 0 occurrence de l'ancien libellé.

5. **Pas de notification au caissier après rejet** (section 6) + **pas de notification/visibilité pour le caissier de remplacement** (section 10)
   - **Cause :** la route `reject` n'appelait aucune alerte ; la route `GET /exceptions` ne laissait pas le caissier de remplacement voir l'autorisation.
   - **Correction :** création des alertes `versement_rejete` et `autorisation_versement_exceptionnel` dans `alerts.js` ; appel dans les routes `reject` et `POST /exceptions` ; filtre `replacementCashierId` dans `exceptions.lister`. **Vérifié en prod :** notification de rejet créée, notification d'exception créée (nom/unité/motif), caissier2 voit l'autorisation.

**Commits déployés :** `7b33981` (charges + notification électronique), `f9b770b` (rotation backups), `d6a5bea` (libellé + notifications rejet/exception), `59bab4f` (rebuild). **Déploy prod `live`** : `dep-dc72b7p7lnhs73bgm5q0`.

---

## 3. MODIFICATIONS BACKEND / BDD

- `server/src/services/charges.js` — correction SQL (alias `p.unit_id`).
- `server/src/routes/payments.js` — champ `payment_method` dans `pendingRow` ; appel `alertRejet` dans `reject`.
- `server/src/services/backup.js` — tri par `mtimeMs` dans la rotation.
- `server/src/services/alerts.js` — types `versement_rejete` et `autorisation_versement_exceptionnel` ; fonctions `alertRejet` et `alertExceptionRemplacement`.
- `server/src/routes/exceptions.js` — import + appel `alertExceptionRemplacement` ; visibilité pour caissier de remplacement.
- `server/src/services/exceptions.js` — filtre `replacementCashierId` dans `lister`.
- **Libellé « Méthode de versement** »** dans `payments.js`, `reports.js`, `excel.js`, `pdf.js`, `Payments.jsx`, `Cash.jsx`, `api.js`.
- **Aucune modification de schéma BDD.** Aucune donnée financière réelle touchée (tests sur base de test + données de test clairement identifiées en prod).

---

## 4. SÉCURITÉ

- **Permissions côté serveur** : PDG lecture seule (mutations 403), caissier restreint à sa caisse/unité, responsable restreint à son unité.
- **Isolation par unité** confirmée pour charges, versements, affectations, exceptions.
- **Anti-doubles** : clôture double (409), double autorisation, double affectation, double validation.
- **Restauration sécurisée** : backup préalable (`pre-restore-*`) avant chaque restauration.
- **Régularisation admin** tracée dans l'audit (ancien/nouveau montant, motif, auteur, date).

---

## 5. SYNCHRONISATION

- **Multi-utilisateurs :** isolement par unité confirmé.
- **Resync montant centralisé :** fonctionnel en prod via JWT admin (6 chauffeurs + 1 véhicule).
- **Backup automatique :** GitHub Actions `backup-db.yml` (cron 30 min).
- **Auto-déploiement :** workflow `deploy.yml` — chaque push `main` déclenche un deploy automatique (valifié).

---

## 6. APPAREILS / FRONT

- **Routes front prod** (`/charges`, `/exceptions`, `/arret-caisse`, `/marques`, `/cash`, `/dashboard`, `/login`) : toutes **HTTP 200**.
- **Service worker :** `sw.js` v3 déployé. **Rechargement forcé (Ctrl+Shift+R) requis une fois.**
- **Tests :** `run-tests.js` → **78/78 réussis**. `test-cahier-charges.js` → **25/25 réussis** (base préparée).

---

## 7. RÈSTE À FAIRE / NOTES

- Aucun point critique en suspens. Toutes les 16 sections sont conformes ou corrigées et testées.
- **Précondition de test :** `test-cahier-charges.js` n'est pas itératif — nécessite une base préparée (versement + session clôturée + V001/V002/V004 supprimés) pour passer à 25/25.
- **Endpoint notifications :** le chemin correct est **`/api/alerts**` (pas `/api/notifications`).
- Serveur de test local sur port 3000 (base `data/ntl-caisse.test.db`).
