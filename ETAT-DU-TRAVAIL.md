# ETAT DU TRAVAIL — NTL GESTION CAISSE (pour reprise)

Date : 2026-11-28. Mission : modifications NTL GESTION CAISSE + déploiement Render + résolution du crash.

## 1. DÉPLOIEMENT RENDER (état)
- **URL** : https://ntl-caisse.onrender.com
- **Service** : `srv-dc53p7k9v7es7392vrb0` (runtime Docker, plan free, Oregon)
- **Clé API Render** : `rnd_G0LLMTPJiK7v11sZ5qfQJ6KiWBfu` — ownerID `tea-dc52ktvf3r2c73d9e140`
- **Dépôt GitHub** : `SYAPTECH/NTL-CAISSE` (branche main)
- **Endpoints API Render** : `GET /v1/services/{id}/deploys`, `POST /v1/services/{id}/deploys` (déclenche deploy manuel), `GET /v1/logs?ownerId=…&resource=…&type=build`
- **Déploy actif** : `dep-dc55ug56e07s7392vrb0` → live (commit `fa13f72` — icône œil). **À vérifier/réactualiser après le dernier commit non déployé.**

## 2. CRASH IDENTIFIÉ ET CORRIGÉ (point critique)
**Symptôme** : l'application « plantait / crashait » (écran blanc / 404) après un déploiement.
**Cause** : le **service worker** (`client/public/sw.js`) mettait en cache `/index.html` mais PAS le bundle JS. Après un déploiement, l'index.html en cache pointait vers un **bundle JS ancien supprimé** → chargement 404 → écran blanc.
**Correction apportée** : refonte de `sw.js` en **cache sécurisé** :
- `/api/*` : toujours réseau (pas de cache).
- `/assets/*` (fichiers de build hachés) : cache-first.
- HTML : **network-first, l'HTML n'est JAMAIS mis en cache** (évite le white screen après déploiement).
- Nouveau cache `ntl-gestion-caisse-v2`, nettoyage des caches anciens en activate.
**État** : ✅ corrigé dans le code source ET dans le build local (`client/dist/sw.js`). **À committer/pousser/redéployer sur Render.**

## 3. CHANGEMENTS FONCTIIONNELS LIVRÉS (tous testés en prod)
- Identité NTL CAISSE → NTL GESTION CAISSE + NDAW TRANSPORTS LOGISTIQUE (titre, manifest, bundle, santé).
- Icône œil (👁️) seul pour le mot de passe (singe 🙈 retiré) — Login + ChangePassword.
- Rôle PDG lecture seule + **blocage serveur** des mutations (POST/PUT/DELETE → 403).
- Rôles dynamiques + permissions créables par admin.
- Numéro de caisse + photo de profil utilisateur.
- Réinitialisation mot de passe obligatoire à la première connexion.
- Profil DEX — Directeur d'Exploitation.
- Marques/modèles SUZUKI SPRESSO / TOYOTA VITZ / SUZUKI DZIRE / SUZUKI CELERIO + saisie libre.
- Types véhicules : Camion / Pick-up / Berline / Camionnette.
- Unités numériques + chef d'unité (remplace Description).
- Graphiques interactifs + comparaisons caisses/chauffeurs/véhicules/unités + filtres période.
- Reçus PDF + Excel auto, partage par e-mail (mailto).
- Pages : Profile, Roles, ChangePassword.

## 4. TESTS RÉALISÉS
- **Backend prod** : 12/12 (PDG lecture 200, mutations 403, reçus PDF/Excel 200, photo 200, rôles 201, num_caisse, chef_unit_name, marques/modèles).
- **Double validation** : caissier 1ère validation ✅, comptable finale ✅, caissier finale 403 ✅, PDG 403 ✅.
- **Test navigateur (Playwright + Chromium)** : **0 crash/erreur console** sur 17 routes × 3 profils (ADMIN, PDG, CAISSIER) — desktop. ✅
- **Test responsive** : EN COURS (à reprendre — script prêt à `scripts/test-responsive.mjs`, couvre iPhone/tablette/desktop).

## 5. PROCHAINES ÉTAPES (reprendre demain)
1. **Committer + pousser + redéployer** la correction du service worker (`sw.js`) sur Render.
2. **Lancer le test responsive complet** (iPhone/tablette/desktop) via `scripts/test-responsive.mjs` — vérifier 0 crash + contenu visible sur mobile.
3. **Vérifier en production** : health, titre, bundle, sw.js déployé, pas de 404 sur assets.
4. **Livrer la version complète** pour test externe (ordinateur, téléphone, iPhone, tablette).
5. **Configurer keep-alive UptimeRobot** (config dans `deploy/RENDER-RUNBOOK.md` section 3 — à activer manuellement ou via token API v3).
6. Optionnel : révoquer jetons GitHub/Render après livraison.

## 6. COMPTES DE TEST
- admin / Admin@ntl!2026
- direction / Direction@ntl!2026
- financier / Financier@ntl!2026
- caissier1 / Caisse@ntl!2026
- caissier2 / Caisse@ntl!2026
- resp1 / Resp@ntl!2026
- resp2 / Resp@ntl!2026
- pdg / Pdg@ntl!2026
(Note : tous ont must_change_password=1 à la création → réinitialisation obligatoire à la première connexion.)

## 7. OUTILS / CHEMINS UTILES
- Serveur local de test : `DB_FILE=./data/ntl-caisse.test.db PORT=3099 node server/src/index.js` (PM2 ou start_process).
- Seed : `DB_FILE=./data/ntl-caisse.test.db node server/src/seed/seed.js`
- Test pages : `node scripts/test-pages.mjs`
- Test responsive : `node scripts/test-responsive.mjs` (à finaliser)
- Playwright installé : `npm i -D playwright` + `npx playwright install chromium` + `npx playwright install-deps chromium` (déps système installées).
- Build client : `cd client && npm run build`
- Commit : `git -c user.name="SYAPTECH" -c user.email="syaptech0@gmail.com" commit`
