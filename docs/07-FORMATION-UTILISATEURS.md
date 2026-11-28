# NTL GESTION CAISSE — Guide de Formation Utilisateurs

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**

Ce guide aide chaque profil à utiliser NTL GESTION CAISSE efficacement et en sécurité.

## Introduction

NTL GESTION CAISSE est l'application de gestion financière et opérationnelle de NTL.
Elle centralise :
- l'enregistrement des recettes des chauffeurs,
- la gestion des caisses,
- la **double validation** des versements,
- les rapports et la supervision.

> ⚠ **Les chauffeurs n'ont pas accès à l'application.**

---

## Module 1 — Connexion & navigation

1. Ouvrir l'application.
2. Saisir **identifiant** + **mot de passe** → **Se connecter**.
3. La **sidebar** (à gauche) propose les modules autorisés pour votre rôle.
4. Déconnexion via **Déconnexion** (en haut à droite).

**Conseil** : changez votre mot de passe au premier accès.

---

## Module 2 — Enregistrement d'un versement (Caissier)

1. **Versements** → **+ Enregistrer**.
2. Cocher : **Chauffeur** (obligatoire), **Véhicule** (facultatif), **Date**,
   **Montant**, **Méthode** (Espèces / Wave / Orange Money / Autre Mobile Money),
   **Référence**.
3. **Enregistrer** → statut **ENREGISTRÉ**.
4. **Valider caisse** → statut **EN ATTENTE** (1ʳᵉ validation).

**Point clé** : le versement n'est **pas** comptabilisé définitivement avant la
validation financière.

---

## Module 3 — Validation financière (Responsable financier)

1. **Versements** → filtre **En attente validation**.
2. **Détail** → **Valider définitif** → statut **VALIDÉ**.

**Règles à retenir :**
- On ne valide que ce qu'on a vérifié.
- Un même utilisateur ne valide pas les deux étapes.
- Le **rejet** exige un **motif**.
- La **correction** d'un versement rejeté relance toute la validation.

---

## Module 4 — Caisse (Caissier)

1. **Caisses** → **Ouvrir la caisse** (solde d'ouverture = 0).
2. Les versements de la session s'affichent : **espèces** (cash) et
   **électronique** séparés.
3. **Clôturer la caisse** → saisir le **montant compté**.

**Points clés :**
- Le solde 0 **ne modifie jamais** les recettes des jours précédents.
- **Espèces ≠ électronique** : ne jamais les mélanger.
- Un **écart** déclenche une **alerte** (à traiter).

---

## Module 5 — Affectations & remplacements (Responsable unité)

1. **Affectations** → **+ Affecter** un véhicule à un chauffeur.
2. Remplacement : **clôturer** l'affectation en cours, puis affecter le nouveau
   chauffeur.
3. Le **historique** est consultable sur chaque fiche.

**Règle :** un véhicule ne peut avoir deux affectations actives simultanées.
La recette d'une journée est attribuée correctement à chaque chauffeur.

---

## Module 6 — Repos & absences (Responsable unité)

- **Repos & absences** → **Jours de repos** : **+ Enregistrer**.
- Décision : **Accepter** ou **Refuser** (motif obligatoire).
- Un repos approuvé : **pas d'objectif**, **pas d'alerte de retard**.

---

## Module 7 — Recettes journalières (Direction / Admin)

1. **Recettes & échéances** → **Configurer** une recette
   (priorité : chauffeur > véhicule > global).
2. **Générer / recalculer** les échéances du jour.
3. Consulter le statut (attendu / partiel / excédentaire / encaisse / retard).

---

## Module 8 — Tableau de bord & alertes

- **Tableau de bord** : indicateurs financiers et opérationnels, classements.
- **Alertes** : 8 types (retards, attentes, écarts, caisses non clôturées…).
  Vérifier régulièrement et marquer comme lues.

---

## Module 9 — Rapports

**Rapports** : choisir le **type** et la **date**, aperçu, export **PDF**/**Excel**.

---

## Module 10 — Sécurité & bonnes pratiques

- **Ne jamais** partager son identifiant.
- **Changer** le mot de passe régulièrement.
- **Ne pas** tenter de se connecter si vous êtes chauffeur.
- Conserver les **reçus PDF**.
- Vérifier les **alertes** quotidiennement.
- En cas de problème, contacter l'**administrateur** ou **SYAPTECH**.

---

## Qui contacter ?

| Situation | Contact |
|-----------|---------|
| Identifiant/mot de passe | Administrateur NTL |
| Bug / erreur de calcul | SYAPTECH |
| Validation financière | Responsable financier |
| Accès caisse | Administrateur |
