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
| 2 | Synchronisation automatique du montant obligatoire | CONFORME | Resync admin, vérification chauffeurs/véhicules mis à jour, historique | ✅ 8 chauffeurs + 4 véhicules mis à jour, historique enregistré | Aucune | **CONFORME** |
| 3 | Ajout rapide chauffeurs/véhicules par responsable d'unité | CONFORME | Création chauffeur + véhicule par resp1 (unité 1), refus caissier (403) | ✅ Chauffeur créé (matricule auto), véhicule créé (identifiant auto), caissier bloqué | Aucune | **CONFORME** |
| 4 | Marques/modèles personnalisés « Autre » | CONFORME | Liste marques/modèles, création marque/modèle personnalisé, persistance BDD | ✅ Marque + modèle personnalisés persistés (custom_brands/custom_models) | Aucune | **CONFORME** |
| 5 | Reçus + visas (date/heure réelles de validation) | CONFORME | Création versement, visa caissier, visa financier, reçus PDF/Excel | ✅ Double validation enregistrée (noms réels + dates réelles en BDD), PDF 200 | Aucune | **CONFORME** |
| 6 | Rejet/correction — double validation, blocage post-validation | CONFORME | Rejet par caissier (bloqué), rejet par financier (accepté), historique validations | ✅ Caissier bloqué, financier accepte, statut « rejete » en BDD | Aucune | **CONFORME** |
| 7 | Rubrique Charges (6 catégories, lignes multiples, totaux, solde net) | **À CORRIGER** | Ajout 2 charges, total agrégé, solde net, isolation unité, exports PDF/Excel | ❌ **Exports PDF/Excel charges → HTTP 500** (bug SQL `c.unit_id` inexistant) | Tri `c.unit_id` → `p.unit_id` dans `charges.lister` | **CORRIGÉ ET TESTÉ** |
| 8 | Versement exceptionnel (autorisation responsable, anti-doubles) | CONFORME | Création autorisation, isolation unité (resp2 bloqué), utilisation, anti-double | ✅ Autorisation créée + utilisée, resp2 bloqué, traçabilité | Aucune | **CONFORME** |
| 9 | Clôture révisée (montant compté, totaux, écart, écart détecté) | CONFORME | Ouverture + clôture session, clôture en double (409), écart calculé, alerte | ✅ Clôture OK, double clôture bloquée (409), écart calculé, alerte écart créée | Aucune | **CONFORME** |
| 10 | Arrêté de caisse journalier (PDF + Excel, logo NTL, visas) | CONFORME | Génération arrêté JSON/PDF/Excel | ✅ PDF 200 (33 KB, 2 pages), Excel 200 (7 KB) | Aucune | **CONFORME** |
| 11 | Réouverture caisse (confirmation, motif, historique, nouvel arrêté) | CONFORME | Réouverture avec motif, historique réouvertures, nouvelle clôture | ✅ Réouverture OK, historique conservé, nouvelle clôture sans écrasement | Aucune | **CONFORME** |
| 12 | Historique / traçabilité (audit) | CONFORME | Vérification audit_logs | ✅ Toutes actions tracées (versements, clôtures, réouvertures, validations, affectations) | Aucune | **CONFORME** |
| 13 | Autorisations côté serveur (PDG lecture seule) | CONFORME | PDG : lecture (200), mutations (403) | ✅ PDG lit (200), création versement/charge/suppression véhicule bloqués (403) | Aucune | **CONFORME** |
| 14 | Sync temps réel multi-utilisateurs + isolement unité | CONFORME | Versement unité 1, caissier2 (unité 2) bloqué, resp1 voit | ✅ Isolement unité confirmé, resp1 voit (200), caissier2 bloqué | Aucune | **CONFORME** |
| 15 | Notifications / alertes (écarts caisse, validation, vérification électronique) | **À CORRIGER** | Vérification notifications | ❌ **Notification « paiement électronique » affichait « (undefined) »** (payment_method absent) | Ajout `payment_method` dans `pendingRow` | **CORRIGÉ ET TESTÉ** |
| 16 | Connexions simultanées + changement d'affectation + situations anormales | CONFORME | 30 logins parallèles, changement d'affectation chauffeur↔véhicule, anti-double | ✅ 30/30 logins OK, affectation + fermeture + historique OK, anti-double affectation OK | Aucune | **CONFORME** |

**Bilan :** 13 **CONFORME**, 3 **CORRIGÉ ET TESTÉ**, 0 NON IMPLÉMENTÉ, 0 NON TESTÉ.

---

## 2. PROBLÈMES IDENTIFIÉS (3)

1. **Exports PDF/Excel des Charges → HTTP 500** (section 7)
   - **Cause :** dans `server/src/services/charges.js`, le filtre d'unité utilisait `c.unit_id`, mais l'alias de la table `payment_charges` est `ch` (la colonne n'existe pas). SQL `no such column: c.unit_id`.
   - **Impact :** les exports des charges étaient inutilisables.

2. **Notification « paiement électronique à vérifier » affichait « (undefined) »** (section 15)
   - **Cause :** dans `server/src/routes/payments.js`, l'objet `pendingRow` passé à `alertElectronicVerification` n'incluait pas `payment_method`, donc le libellé de la méthode était `undefined`.

3. **Rotation des backups éliminait les sauvegardes régulières** (bug détecté via test 30c)
   - **Cause :** dans `server/src/services/backup.js`, `rotateBackups` triait les fichiers **alphabétiquement**. Les fichiers `ntl-caisse-*` étant avant `pre-restore-*` ('n' < 'p'), les sauvegardes régulières étaient considérées comme les plus anciennes et supprimées en premier.
   - **Impact :** le backup fraîchement créé était immédiatement éliminé → restauration impossible (test 30c échouait).

---

## 3. CORRECTIONS APPORTÉES (3)

1. **`server/src/services/charges.js`** — `where.push('c.unit_id = ?')` → `where.push('p.unit_id = ?')`. **Vérifié en prod :** exports charges PDF/Excel → HTTP 200.
2. **`server/src/routes/payments.js`** — ajout de `payment_method: paymentMethodNorm` dans `pendingRow`. **Vérifié :** notification affiche maintenant « (wave) » au lieu de « (undefined) ».
3. **`server/src/services/backup.js`** — `rotateBackups` trie désormais par **date de modification** (`mtimeMs`) au lieu du nom. **Vérifié :** backup créé + restauration exécutée (test 30c passe).

**Commits déployés :** `7b33981` (charges + notification), `f9b770b` (rotation backups). **Déploy prod `live` :** `dep-dc71vvk0916s73f71phg`.

---

## 4. MODIFICATIONS BACKEND / BDD

- `server/src/services/charges.js` — correction SQL (alias `p.unit_id`).
- `server/src/routes/payments.js` — champ `payment_method` dans l'objet de notification.
- `server/src/services/backup.js` — tri par `mtimeMs` dans la rotation.
- **Aucune modification de schéma BDD.** Aucune donnée financière réelle touchée (tests réalisés sur base de test + données de test clairement identifiées en prod).

---

## 5. SÉCURITÉ

- **Permissions côté serveur** vérifiées : PDG lecture seule (mutations 403), caissier restreint à sa caisse/unité, responsable restreint à son unité (création chauffeur/véhicule, autorisation exceptionnelle, affectation).
- **Isolation par unité** confirmée pour charges, versements, affectations.
- **Anti-doubles** : clôture double (409), double autorisation exceptionnelle, double affectation, double validation.
- **Restauration sécurisée** : backup préalable (`pre-restore-*`) avant chaque restauration.

---

## 6. SYNCHRONISATION

- **Multi-utilisateurs :** isolement par unité confirmé (caissier2 ne voit pas les données unité 1).
- **Resync montant centralisé :** fonctionnel en prod via JWT admin (6 chauffeurs + 1 véhicule mis à jour).
- **Backup automatique :** GitHub Actions `backup-db.yml` (cron 30 min) — CI validé.
- **Auto-déploiement :** workflow `deploy.yml` — chaque push `main` déclenche un deploy automatique (valifié, run #7 success + déplois récents `live`).

---

## 7. APPAREILS / FRONT

- **Routes front prod** (`/charges`, `/exceptions`, `/arret-caisse`, `/marques`, `/cash`, `/dashboard`, `/login`) : toutes **HTTP 200**.
- **Service worker :** `sw.js` v3 (`ntl-gestion-caisse-v3`, `skipWaiting`, `clients.claim`) déployé. **Rechargement forcé (Ctrl+Shift+R) requis une fois** pour que le SW v3 prenne le contrôle.
- Tests `run-tests.js` : **78/78 réussis**. Tests cahier des charges : **25/25 réussis** (sur base préparée).

---

## 8. RÈSTE À FAIRE / NOTES

- Aucun point critique en suspens. Toutes les 16 sections sont conformes ou corrigées et testées.
- **Précondition de test :** le script `test-cahier-charges.js` n'est pas itératif — il nécessite une base préparée (versement existant + session clôturée + V001/V002/V004 supprimés) pour passer à 25/25. Sur base fraîche non préparée, certains scénarios échouent par défaut de préconditions (données absentes), pas par défaut fonctionnel.
- Le serveur de test tourne localement sur le port 3000 (base `data/ntl-caisse.test.db`).
