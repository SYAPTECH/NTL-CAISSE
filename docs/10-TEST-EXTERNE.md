# NTL GESTION CAISSE — Mémo de test externe

**Date** : 27 novembre 2026 · **Version** : 1.0.0 · **Développeur** : SYAPTECH
**État** : Application terminée, **livrée pour tests externes**. Serveur en mode **production** (SPA + API + PWA sur un même port).

---

## 1. URL d'accès (test externe)

Ouvrir dans un navigateur (ordinateur, tablette, smartphone) :

```
https://3000-im01xfcxuyexsrm6vy503.e2b.app
```

- Une seule URL : **interface + API + PWA** sont servies par le même serveur.
- **Installable** : fonction « Ajouter à l'écran d'accueil » → application NTL GESTION CAISSE (PWA), accessible hors connexion en lecture.
- Le serveur est supervisé (PM2 + heartbeats) et l'API répond `/api/health` = 200.

## 2. Identifiants de test

L'identification se fait par **nom d'utilisateur (username)** + mot de passe.

| Profil | Username | Mot de passe | Rôle |
|--------|----------|--------------|------|
| Administrateur | `admin` | `Admin@ntl!2026` | Administrateur (utilisateurs, backups, tout) |
| Direction | `direction` | `Direction@ntl!2026` | Direction (consultation + validations) |
| Financier | `financier` | `Financier@ntl!2026` | Financier (validations, recettes) |
| Caissier 1 | `caissier1` | `Caisse@ntl!2026` | Caissier (saisie paiements, caisse) |
| Caissier 2 | `caissier2` | `Caisse@ntl!2026` | Caissier (saisie paiements, caisse) |
| Responsable 1 | `resp1` | `Resp@ntl!2026` | Responsable (suivi) |
| Responsable 2 | `resp2` | `Resp@ntl!2026` | Responsable (suivi) |

> Pour les tests réels : changer les mots de passe après premier déploiement sur le serveur final.

## 3. Scénarios de test à valider (multi-appareils)

1. **Connexion multi-appareils** — ouvrir l'URL sur **2 appareils** (ex. ordinateur + smartphone) et se connecter avec 2 comptes différents **en même temps**. Vérifier que les deux restent connectés.
2. **Saisie caisse** — caissier saisit un paiement (espèces / électronique), génère un reçu.
3. **Double validation** — le paiement passe en statut « en attente de validation ». Le financier/direction le valide. Vérifier le changement de statut.
   - Test de refus : validation refusée avec un motif obligatoire.
4. **Synchronisation hors-ligne** — sur un appareil, couper Internet, saisir un paiement (enregistré localement). Rétablir Internet → **synchronisation automatique** vers la base centrale. Vérifier que le paiement apparaît et qu'**aucun doublon** n'est créé.
5. **Recettes** — générer un rapport de recettes (PDF/XLSX). Vérifier l'attribution chauffeur→véhicule→global.
6. **Clôture de caisse** — clôturer une session ; vérifier l'immutabilité et les alertes d'écart.
7. **Profils & autorisations** — un caissier ne doit pas accéder aux utilisateurs/backups (403).
8. **Sauvegarde / restauration** — administrateur : lister les backups, en créer un, et tester la restauration (disponible via l'API `/api/backups`).

## 4. Points de vérification techniques (déjà confirmés)

- `GET /` → 200 (SPA production)
- `GET /manifest.webmanifest`, `/sw.js`, `/ntl-logo.jpg` → 200 (PWA + filigrane)
- `GET /api/health` → 200
- `POST /api/auth/login` (username/password) → token JWT
- Endpoints protégés → 200 avec token ; 401/403 sans/avec mauvais rôle
- **Filigrane NTL** : logo officiel visible discrètement en arrière-plan de toutes les interfaces.
- **Supervision** : PM2 en ligne, heartbeats actifs, relance automatique après crash.

## 5. Ressources livrées

- `docs/09-NOTICE.md` — notice utilisateur courte
- `docs/08-RAPPORT-LIVRAISON-FINALE.md` — rapport de livraison complet
- `docs/05-RAPPORT-DE-TEST.md` — rapport de tests (101 vérifications, 0 échec)
- `deploy/` — artefacts de déploiement (PM2, supervision, install Oracle Cloud, runbook)
- `scripts/test-all.sh` et `scripts/final-tests.sh` — suites de tests automatisées

## 6. Problèmes restants

- **Déploiement définitif** : l'application est testable **externement** via l'URL ci-dessus (environnement de test). Le déploiement **permanent HTTPS** sur Oracle Cloud Always Free est prêt (scripts + runbook) et nécessite un compte Oracle Cloud pour provisionner la VM.
