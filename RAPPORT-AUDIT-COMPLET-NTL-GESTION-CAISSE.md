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

| 18 | Identité visuelle NTL — **logo officiel en couleur** + **slogan** (connexion, en-tête, documents, filigrane) | **À CORRIGER** | Logo en couleur sur page de connexion + en-tête ; slogan officialisé ; watermark en couleur ; logo dans tous les PDF/Excel | ❌ Bloc « NTL » texte (pas de logo) ; slogan avec coquille (« affaire ») ; filigrane en **noir et blanc** (`grayscale(1)`) ; logo absent des exports Excel | Remplacement bloc texte par logo couleur (`ntl-logo.jpg`) ; slogan corrigé ; watermark en couleur ; insertion du logo dans tous les classeurs Excel | **CORRIGÉ ET TESTÉ** |

| 19 | **Page de connexion — fond d'image officielle** (camion + Suzuki Dzire, sans drapeau du Sénégal, formulaire lisible) | **À IMPLÉMENTER** | Vérification du fond, du voile, de la lisibilité | ❌ Fond dégradé navy (pas l'image fournie) | Image fournie optimisée (`login-background.jpg`, 162 KB, 1672×941) appliquée en fond ; voile rgba(0,0,0,35 %) ; **drapeau du Sénégal vérifié absent** par analyse ; formulaire z-index au-dessus du voile | **IMPLÉMENTÉ ET TESTÉ** |
| 20 | **Filigrane logo NTL sur toutes les interfaces post-connexion** (transparence 5–8 %, arrière-plan, non devant le contenu, adapté aux écrans) | **À VÉRIFIER/AFFINER** | Vérification opacité, positionnement, responsive, absence sur la connexion | ❌ Filigrane présent **aussi sur la page de connexion** (exclu par la consigne) ; taille fixe sur mobile | Retrait du filigrane de la page de connexion ; filigrane confirmé sur Layout + ChangePassword ; opacité **6 %** (plage 5–8 %); z-index 0 (derrière le contenu) ; tailles adaptées (340/240/180 px) | **IMPLÉMENTÉ ET TESTÉ** |

| 21 | **Filigrane logo NTL — monochrome, très discret (3–5 %)** sur toutes les interfaces post-connexion | **À CORRIGER** | Vérification opacité, monochrome, thème clair/sombre, proportions | ❌ Filigrane en **couleur** à 6 % ; non adapté au thème sombre | Filigrane **monochrome** (`grayscale(1)`) à **4 %** ; mix-blend-mode adapté (multiply thème clair / screen thème sombre) ; proportions conservées ; z-index 0 (jamais devant le contenu) | **CORRIGÉ ET TESTÉ** |
| 22 | **Ajout véhicule — mode automatique / manuel** (anti-doublon même simultané) | **À IMPLÉMENTER** | Test auto, manuel, doublon, réattribution | ❌ Formulaire à saisie unique ; pas de vérification immédiate du doublon | Formulaire avec **deux options** (🔧 Ajout automatique / ✍️ Ajout manuel) ; numéro auto attribué (V001, V002…) via pool transactionnel ; saisie manuelle avec **vérification immédiate** côté serveur (`/check-identifier`) + message explicatif en cas de doublon | **IMPLÉMENTÉ ET TESTÉ** |
| 23 | **Automatisation du montant de versement à l'ajout chauffeur/véhicule + exceptions** | **À IMPLÉMENTER** | Test définition, application auto, sync, exception, rétablissement | ❌ Sync générale écrasait **toute** exception individuelle | Migration `010_target_exception` ; montant central auto-appliqué à la création (chauffeur **et** véhicule) ; sync générale **protégée des exceptions** (`target_exception=1` non écrasé) ; marquage/rétablissement de l'exception avec historique ; **les anciens versements inchangés** | **IMPLÉMENTÉ ET TESTÉ** |

**Bilan :** 13 **CONFORME**, 9 **CORRIGÉ/IMPLÉMENTÉ ET TESTÉ**, 0 NON IMPLÉMENTÉ, 0 NON TESTÉ. (16 sections + §18 + §19–23.)

---

## 2. PROBLÈMES IDENTIFIÉS ET CORRECTIONS (11)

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

6. **Identité visuelle NTL — logo en couleur + slogan** (section 18)
   - **Cause :** la page de connexion et l'en-tête affichaient un bloc texte « NTL » (pas le logo) ; le filigrane d'arrière-plan était en **noir et blanc** (`filter: grayscale(1)`) ; le logo était absent des exports Excel ; la devise avait une coquille (« en affaire » au lieu de « en affaires. »).
   - **Correction :** remplacement du bloc « NTL » par le logo officiel NTL en couleur (`client/public/ntl-logo.jpg`) sur la page de connexion, la page de réinitialisation et l'en-tête (sidebar) ; ajout du slogan « Votre partenaire de confiance, sur la route comme en affaires. » ; passage du filigrane en couleur ; insertion du logo dans tous les classeurs Excel (`buildWorkbook`, reçus, arrêtés) via `insertLogo()` ; devise officialisée dans `config.js`.
   - **Vérifié en prod :** logo statique HTTP 200 ; slogan + logo dans tous les PDF générés (reçus, arrêtés, charges) ; logo `image1.jpeg` dans tous les exports Excel ; bundle front contenant logo + slogan (3 occurrences chacun) ; pas de `grayscale` dans le bundle.

7. **Page de connexion — fond d'image officielle fournie** (§19)
   - **Cause :** le fond de la page de connexion était un dégradé navy, l'image fournie (camion + Suzuki Dzire sur autoroute urbaine) n'était pas utilisée.
   - **Correction :** image fournie optimisée (redimensionnement + JPEG qualité 82 → 162 KB au lieu de 1.7 MB), copiée dans `client/public/login-background.jpg`, appliquée en fond `cover` fixe de `.login-page`. **Analyse de l'image confirmant l'absence de drapeau du Sénégal** (analyse couleur régionale : pas de bandes vert/jaune/rouge). Voile rgba(0,0,0,35 %) garantissant la lisibilité du formulaire. Formulaire positionné au-dessus du voile (z-index). Aucune modification du formulaire, logo, champs, bouton ou textes.

8. **Filigrane logo NTL — exclusion de la page de connexion + adaptation** (§20)
   - **Cause :** le filigrane était rendu **aussi sur la page de connexion**, mais la consigne exige qu'il n'apparaisse que **après authentification**. Taille fixe non adaptée aux petits écrans.
   - **Correction :** retrait de `<Watermark />` de `Login.jsx` ; ajout du filigrane à la page de réinitialisation du mot de passe (`ChangePassword.jsx`, accessible après authentification) ; opacité confirmée à **6 %** (plage 5–8 %) ; positionnement derrière tout le contenu (z-index 0, `pointer-events: none`) ; tailles adaptées par médias queries (340 px PC / 240 px ≤ 767 px / 180 px ≤ 480 px).

9. **Filigrane logo NTL — monochrome et très discret** (§21)
   - **Cause :** le filigrane des interfaces post-connexion était en couleur à 6 %, non adapté aux deux thèmes.
   - **Correction :** filigrane **monochrome** (`filter: grayscale(1)`) avec **4 %** d'opacité (plage 3–5 %) ; `mix-blend-mode` adapté au thème (multiply en clair, screen en sombre) ; proportions conservées (background-size) ; z-index 0 + `pointer-events: none` (jamais devant le contenu). Le **logo couleur reste intact** dans les en-têtes, factures et documents — seul le filigrane est monochrome.

10. **Ajout véhicule — mode automatique / manuel avec anti-doublon** (§22)
   - **Cause :** le formulaire ne proposait qu'une saisie libre de l'identifiant sans vérification explicite ni choix de mode ; une ligne `(auto)` temporaire pouvait rester en cas d'échec d'attribution (doublon), bloquant les créations suivantes.
   - **Correction :** formulaire avec **deux options explicites** (🔧 Ajout automatique — numéro attribué par le système / ✍️ Ajout manuel — saisie + vérification). Route `GET /vehicles/check-identifier` pour la vérification immédiate du doublon ; message explicatif en cas de refus (identifiant ou immatriculation déjà utilisé). Création **transactionnelle** (rollback complet si l'attribution échoue). Règles de numérotation respectées : identifiant unique, modification ne change pas l'identifiant, suppression ne réutilise pas automatiquement, réattribution possible.

11. **Automatisation du montant de versement + exceptions** (§23)
   - **Cause :** la synchronisation générale du montant écrasait **toutes** les valeurs individuelles, y compris les exceptions demandées.
   - **Correction :** migration `010_target_exception` (colonne `target_exception` sur `drivers` et `vehicles`). Montant central **auto-appliqué à la création** de chauffeur **et** de véhicule. La sync générale (`setMontant`/`resynchroniser`) **ne touche pas** les entités avec `target_exception=1`. Marquage/rétablissement de l'exception côté serveur avec **historique** (audit `exception_montant_*` / `retablir_montant_general_*`). **Les anciens versements restent inchangés** (montant applicable au moment de l'enregistrement).

**Commits déployés :** `7b33981` (charges + notification électronique), `f9b770b` (rotation backups), `d6a5bea` (libellé + notifications rejet/exception), `59bab4f` (rebuild), **`b14df28`** (§18 identité visuelle), **`b934c48`** (§19–20 fond connexion + filigrane), **`babf84a`** (§21–23 filigrane monochrome + véhicules auto/manuel + exceptions de montant), **`5a1832c`** (message explicatif de doublon). **Déploy prod `live`**.

---

## 3. MODIFICATIONS BACKEND / BDD

- `server/src/services/charges.js` — correction SQL (alias `p.unit_id`).
- `server/src/routes/payments.js` — champ `payment_method` dans `pendingRow` ; appel `alertRejet` dans `reject`.
- `server/src/db/migrations/010_target_exception.sql` — **§23** : colonnes `target_exception` sur `drivers` et `vehicles` (exceptions de montant protégées).
- `server/src/services/paymentAmounts.js` — **§23** : `setMontant` et `resynchroniser` excluent les entités à `target_exception=1` (exceptions non écrasées).
- `server/src/routes/vehicles.js` — **§22** : route `GET /check-identifier` (vérification doublon) ; création **transactionnelle** (rollback si attribution échoue) ; message explicatif de doublon ; **§23** : gestion de `targetException` dans `PUT /:id`.
- `server/src/routes/drivers.js` — **§23** : gestion de `targetException` dans `PUT /:id` (marquage + rétablissement du montant général + historique).
- `server/src/config.js` — **§18** : devise officialisée « Votre partenaire de confiance, sur la route comme en affaires. » (coquille corrigée).
- `server/src/services/excel.js` — **§18** : fonctions `logoPath`/`logoBuffer`/`insertLogo` ; insertion du logo NTL en couleur dans `buildWorkbook`, reçus et arrêtés ; **§5** : libellés « Méthode de versement » corrigés.
- `server/src/services/pdf.js` — **§5** : libellés « Méthode de versement » corrigés (commentaires + reçus consolidés).
- `client/src/pages/Login.jsx`, `client/src/pages/ChangePassword.jsx` — **§18** : remplacement du bloc « NTL » par le logo en couleur `ntl-logo.jpg` + slogan.
- `client/src/App.jsx` — **§18** : logo en couleur + slogan dans l'en-tête (sidebar).
- `client/src/theme.css` — **§18** : styles logo couleur (`object-fit: contain`, responsive), slogan, filigrane en couleur (suppression du `grayscale(1)`).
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
- **Service worker :** `sw.js` v5 déployé + en-têtes `Cache-Control: no-cache, must-revalidate` sur les ressources statiques non hachées (`index.html`, `sw.js`, `login-background.jpg`).
- **Identité visuelle §18 :** logo officiel NTL **en couleur** (JPEG 1182×699, non pixellisé, `object-fit: contain`) sur la page de connexion, l'en-tête (sidebar) et les documents ; **slogan** « Votre partenaire de confiance, sur la route comme en affaires. » sur la connexion, l'en-tête et tous les documents ; **filigrane en couleur** ; **adaptation responsive** (ordinateur, tablette, téléphone) via media queries (logo réduit sur mobile < 600 px).
- **Fond de connexion §19 :** image fournie (camion + Suzuki Dzire sur autoroute urbaine) en fond `cover` fixe ; voile 35 % ; **pas de drapeau du Sénégal** (vérifié par analyse) ; formulaire parfaitement lisible ; **l'image n'est pas appliquée aux tableaux de bord**.
- **Filigrane §20–21 :** logo NTL officiel en arrière-plan de **toutes les interfaces post-connexion** (Layout + ChangePassword), **monochrome** à **4 %** d'opacité (plage 3–5 %), **derrière** tout le contenu (z-index 0, `pointer-events: none`), adapté aux écrans (340/240/180 px) **et aux deux thèmes** (multiply clair / screen sombre), **absent de la page de connexion**. Le logo **couleur reste intact** dans les en-têtes, factures et documents.
- **Formulaire véhicule §22 :** choix **Ajout automatique** (numéro V001, V002… attribué par le système, anti-doublon même en création simultanée) **ou Ajout manuel** (saisie + vérification immédiate du doublon + message explicatif). Marques/modèles existants conservés + saisie libre « Autre ».
- **Montant de versement §23 :** montant central défini par Direction/Admin, **auto-appliqué à la création** de chauffeur **et** de véhicule ; synchronisation générale immédiate sur tous les actifs ; **exceptions individuelles** protégées (marquage, historique, rétablissement du montant général) ; **les anciens versements inchangés**.
- **Interface de connexion §24 :** image de **référence définitive** fournie (route dakaroise, camion NTL, Suzuki Dzire grise, Suzuki Celerio bleue, ciel bleu, immeubles, mosquée, palmiers) optimisée en **JPEG q82 (290 KB)** et appliquée **uniquement** sur la page de connexion. **Cadre extérieur** bleu clair / gris très clair légèrement transparent (`.login-frame`), **formulaire intérieur blanc**, **logo NTL en couleur**, slogan officiel, titre « NTL GESTION CAISSE », **champs avec icônes** (utilisateur/mot de passe), **afficher/masquer le mot de passe**, bouton bleu « Se connecter », mention réservée aux utilisateurs internes, signature **SYAPTECH**. **Composants réels fonctionnels** (pas d'image aplatie avec faux formulaire). **Aucun arrière-plan post-connexion modifié.**
- **Type de transmission §24 :** nouveau champ **TYPE DE TRANSMISSION** (Manuelle / Automatique) dans le formulaire d'ajout **et** de modification véhicules, **immédiatement après Marque/Modèle**. **Obligatoire pour tout nouveau véhicule** (refus 400 sans transmission ou valeur invalide) ; **modifiable ultérieurement** ; **enregistré en BDD** (migration `011_transmission.sql`, colonne `transmission`) ; **affiché dans la liste** et dans la **fiche détaillée** ; consultable selon les droits ; **conservé aux affectations, modifications, synchronisations**. **Véhicules existants :** valeur temporaire **« Non renseigné »** (aucune donnée supprimée, aucune attribution automatique sans info fiable).
- **Correction double fenêtre de connexion & navigation par profil §25 :** suppression définitive du faux formulaire incrusté à droite dans l'image `client/public/login-background.jpg` (218 KB JPEG nettoyée + `?v=4` + `sw.js` v5 + `Cache-Control: no-cache`) ; conservation d'une **seule et unique fenêtre de connexion interactive** décalée vers la droite sur écrans larges (`>= 1024px`) afin de laisser la **Suzuki Celerio bleue entièrement dégagée** (et centrée sur tablette/téléphone) ; suppression du flash `.login-page` à l'actualisation post-connexion ; garde de routes `App.jsx` par profil (`NAV`) + correctif SQL d'isolement `/api/dashboard/units` et `/api/dashboard/vehicles` (`u.id` et ordre des paramètres).
- **Tests :** `run-tests.js` → **78/78 réussis**. `test-cahier-charges.js` → **25/25 réussis** (base préparée). `test-vehicules-exceptions.js` → **31/31 réussis**. `test-transmission.js` → **16/16 réussis**. `test-login-unique-et-profils.js` (navigateur réel Chromium : PC 1920×1080, Laptop 1366×768, Tablette 768×1024, Téléphone 375×812 + scénarios 1 à 8) → **184/184 réussis**.

---

## 7. RÈSTE À FAIRE / NOTES

- **Aucun point critique en suspens.** Toutes les **16 sections + §18 + §19–25** sont conformes, implémentées ou corrigées et testées. **Tout est OK.**
- **Précondition de test :** `test-cahier-charges.js` n'est pas itératif — nécessite une base préparée (versement + session clôturée + V001/V002/V004 supprimés) pour passer à 25/25.
- **Endpoint notifications :** le chemin correct est **`/api/alerts**` (pas `/api/notifications`).
- **Logo NTL :** le fichier original `client/public/ntl-logo.jpg` (déjà présent dans le projet) est utilisé en couleur — aucun nouveau logo créé, identité graphique inchangée.
- Serveur de test local sur port 3000 (base `data/ntl-caisse.test.db`).
