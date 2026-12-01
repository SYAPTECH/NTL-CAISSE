# NTL GESTION CAISSE — ÉTAT DE SAUVEGARDE POUR REPRISE DU TRAVAIL

## 1. Informations générales & Déploiement actif
- **Application** : NTL GESTION CAISSE — NDAW TRANSPORTS LOGISTIQUE (SYAPTECH)
- **URL de production (live)** : https://ntl-caisse.onrender.com
- **Dépôt GitHub (`main`)** : https://github.com/SYAPTECH/NTL-CAISSE (branche `main` synchronisée)
- **Dernier commit déployé** : `9e9ec4d` (*style(login): decaler la fenetre de connexion vers la droite sur PC pour degager la Suzuki Celerio bleue*)
- **Service Worker actif** : `ntl-gestion-caisse-v5` (+ `Cache-Control: no-cache, must-revalidate` sur les fichiers statiques non hachés)

---

## 2. Travaux finalisés, testés et déployés
1. **Interface de connexion unique & positionnement ajusté (§24–§25)** :
   - Suppression définitive du second formulaire factice qui était incrusté dans l'image `client/public/login-background.jpg` (218 Ko JPEG nettoyée).
   - **Une seule et unique fenêtre de connexion interactive** (`Login.jsx`), décalée vers la droite sur écrans larges (`>= 1024 px`) pour laisser **le camion NTL, la Suzuki Dzire grise et la Suzuki Celerio bleue intégralement visibles**, et centrée sur tablette/téléphone.
   - Conservation intégrale du design officiel : logo NTL en couleur, slogan officiel, titre **NTL GESTION CAISSE**, champs Nom d'utilisateur / Mot de passe avec icônes et bouton afficher/masquer (`👁️`), bouton **Se connecter**, mention réservée aux utilisateurs internes, signature **SYAPTECH**.
2. **Navigation post-connexion & respect des profils (§25)** :
   - Disparition complète de la fenêtre de connexion après authentification, aucun flash au rafraîchissement (`F5`), session maintenue.
   - Garde de routes par profil dans `client/src/App.jsx` conforme à `NAV` (Administrateur, Direction, Responsable financier / Comptable, Caissier isolé sur sa caisse, Responsable d'unité isolé sur son unité, PDG en lecture seule).
   - Correctif SQL d'isolement dans `server/src/routes/dashboard.js` (`/api/dashboard/units` et `/api/dashboard/vehicles`).
   - Déconnexion propre avec révocation du jeton, purge locale et blocage immédiat de toute URL interne non authentifiée.
3. **Type de transmission des véhicules (§24)** :
   - Champ obligatoire **TYPE DE TRANSMISSION** (`Manuelle` / `Automatique`) immédiatement après Marque/Modèle en ajout et modification, enregistré en BDD (`011_transmission.sql`), affiché dans la liste et la fiche détaillée, conservé aux affectations (`Non renseigné` temporaire pour les anciens véhicules sans perte de données).
4. **Ensemble des modules métier (§1 à §23)** :
   - Chauffeurs, Véhicules (ajout auto/manuel anti-doublon), Affectations & remplacements, Repos & absences, Unités, Versements (Espèces, Wave, Orange Money, Autre Mobile Money), Double validation, Rejets & régularisations, Charges, Caisses & arrêtés de caisse, Versements exceptionnels, Montant centralisé & exceptions protégées, Rapports PDF/Excel, Filigrane monochrome discret post-connexion, Sauvegardes & restaurations.

---

## 3. Suites de tests validées à 100 %
- `node scripts/test-login-unique-et-profils.js` (Chromium réel — PC 1920×1080, Laptop 1366×768, Tablette 768×1024, Téléphone 375×812 + scénarios 1 à 8) : **184 / 184 réussis**
- `node scripts/run-tests.js` : **78 / 78 réussis**
- `node scripts/test-vehicules-exceptions.js` : **31 / 31 réussis**
- `node scripts/test-transmission.js` : **16 / 16 réussis**

---

## 4. Reprise rapide du travail
```bash
# 1. Installer les dépendances (racine + client)
npm install
cd client && npm install && npm run build && cd ..

# 2. Démarrer le serveur (base par défaut ou base de test)
PORT=3000 node server/src/index.js
```
La sauvegarde de la base de données de production (`data/backups/ntl-caisse-production-latest.db`) est incluse dans l'archive et déposée séparément dans le dossier Google Drive.
