# PROTOCOLE DE TEST — NTL GESTION CAISSE (multi-utilisateurs / multi-appareils)

**Date** : 2026-12-01 · **Environnement** : production `https://ntl-caisse.onrender.com`

Ce protocole prépare et guide le **test massif** avec plusieurs personnes connectées
en même temps, sur des appareils différents (PC, tablette, mobile Android et iPhone).

---

## 0. État de la plateforme (vérifié avant test)

| Point | État |
|---|---|
| Serveur en production | ✅ en ligne (HTTP 200, réponse < 0.15 s) |
| Base SQLite en **mode WAL** | ✅ permet connexions concurrentes (lecture + écriture) |
| `busy_timeout` | ✅ 5000 ms |
| Authentification JWT | ✅ login + **refresh token** (rotation, multi-appareil) |
| Rate limit login | ⚠️ 30 connexions / 15 min par IP (suffisant pour un test raisonné) |
| Sauvegarde automatique | ✅ GitHub Actions (branche `backups`) + restauration après deploy |
| Données de test existantes | ✅ 1 versement 35000, 2 charges (2000), session caisse, réouverture |

---

## 1. Comptes de test disponibles

| Compte | Rôle | Mot de passe | Unité |
|---|---|---|---|
| `admin` | administrateur (visibilité globale) | `Admin@ntl!2026` | — |
| `caissier1` | caissier | `Caisse@ntl!2026` | Unité 1 |
| `caissier2` | caissier | `Caisse@ntl!2026` | Unité 2 |

> Chaque caissier ne voit/modifie **que sa propre unité** (isolement côté serveur).

---

## 2. Préparation du test

### 2.1. Répartir les rôles et appareils
Assignez à chaque testeur :
- un **rôle** (caissier1 → unité 1, caissier2 → unité 2, admin → supervision) ;
- un **appareil** (PC, tablette, Android, iPhone).

### 2.2. Connexion sur chaque appareil
1. Ouvrir l'URL : `https://ntl-caisse.onrender.com`
2. Se connecter avec le compte assigné.
3. Vérifier que la session reste active (le **refresh token** maintient la session
   pendant l'expiration du token d'accès — testé OK).

### 2.3. Point de départ commun
Tous les testeurs partent de la **session de caisse id=1** existante
(solde brut 35000, charges 2000, solde net 33000).

---

## 3. Scénarios de test concurrents

### Scénario A — Connexions simultanées
- [ ] 3+ personnes connectées en même temps sur des appareils différents.
- [ ] Chacune accède aux pages sans erreur (chargement, navigation).
- [ ] Aucun blocage / message « session invalidée » pendant la navigation.

### Scénario B — Charges parallèles
- [ ] Chaque caissier saisit des **charges** sur son versement en même temps.
- [ ] Vérifier que les totaux agrégés se mettent à jour correctement.
- [ ] Vérifier l'isolement : caissier1 ne voit pas les charges de l'unité 2.

### Scénario C — Arrêté de caisse
- [ ] Un caissier génère l'**arrêté de caisse** PDF/Excel pendant qu'un autre
   saisit des charges → vérifier que le total reflète l'état au moment de la génération.

### Scénario D — Réouverture / clôture
- [ ] Un utilisateur réouvre la caisse (motif obligatoire), un autre la clôture
   après → vérifier l'historique des réouvertures et la re-clôture sans erreur.

### Scénario E — Exceptions (versement auprès caissier autre unité)
- [ ] Caissier1 demande une **autorisation exceptionnelle** pour versement auprès
   caissier2 → vérifier motif obligatoire + traçabilité + anti-double.

### Scénario F — Appareils mobiles
- [ ] Tester sur **tablette**, **Android** et **iPhone** : affichage, saisie de
   charges, export PDF/Excel, réouverture de caisse.
- [ ] Vérifier l'adaptabilité de l'interface (responsive).

### Scénario G — Persistance des données
- [ ] Vérifier qu'une opération faite sur un appareil est visible sur un autre
   (base partagée centralisée).

---

## 4. Ce qu'il faut surveiller

- **Erreurs 500** ou messages « Session invalidée » → signaler (refresh token).
- **Blocage « Trop de tentatives de connexion »** → le rate limit est 30/15 min
  par IP. Si plusieurs testeurs sont sur la même connexion réseau, coordonner les
  connexions ou attendre la fenêtre.
- **Données qui ne se mettent pas à jour** → vérifier l'isolation par unité.
- **Export PDF/Excel** qui échoue → vérifier que le générateur est accessible.

---

## 5. Après le test

- La base est **automatiquement sauvegardée** sur GitHub (branche `backups`).
- Si un deploy est nécessaire, les données sont **restaurés automatiquement**
  depuis GitHub au démarrage.
- Pour nettoyer/reinitialiser les données de test : relancer un deploy (la base
  est restaurée à l'état de la dernière sauvegarde) ou demander une restauration.

---

## 6. Support

- Rapport final : `RAPPORT-FINAL-CAHIER-CHARGES.md`
- Scripts de test : `scripts/test-cahier-charges.js`, `scripts/run-tests.js`
- URL : `https://ntl-caisse.onrender.com`
