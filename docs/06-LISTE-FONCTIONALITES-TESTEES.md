# NTL GESTION CAISSE — Liste des Fonctionnalités Testées

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**
**Date** : 2026-11-27

## Authentication & sécurité
- [x] Connexion par identifiant/mot de passe
- [x] Connexion invalide refusée
- [x] **Refus de connexion pour un chauffeur** (pas d'accès à l'application)
- [x] JWT (token d'accès + refresh token haché)
- [x] Profil utilisateur `/auth/me`
- [x] **Permissions côté serveur** par rôle (middleware)
- [x] **Journal d'audit immuable** (traces non modifiables par les utilisateurs)
- [x] Rate limiting (login anti-brute-force)

## Utilisateurs & rôles
- [x] 5 rôles : administrateur, direction, financier, caissier, responsable d'unité
- [x] Création / modification / désactivation de compte
- [x] Réinitialisation de mot de passe
- [x] Chauffeur **sans** compte applicatif

## Unités, chauffeurs, véhicules
- [x] Gestion des unités
- [x] Registre chauffeurs (**pas de suppression d'historique**)
- [x] Registre véhicules
- [x] Historique complet d'affectation par chauffeur et véhicule
- [x] **Chauffeur : pas d'accès à l'application**

## Affectations & remplacements
- [x] Création d'affectation véhicule/chauffeur
- [x] **Doublon d'affectation active bloqué**
- [x] Clôture d'affectation
- [x] **Remplacement** pendant un jour de repos
- [x] **Historique conservé** après remplacement
- [x] **Attribution correcte de la recette** (2 chauffeurs sur 1 véhicule le même jour)

## Repos & absences
- [x] Enregistrement d'un jour de repos (demande/prévu)
- [x] Acceptation / refus (refus = motif obligatoire)
- [x] **Pas d'objectif, pas d'alerte de retard** sur repos approuvé
- [x] Réaffectation du véhicule pendant le repos
- [x] Déclaration et décision sur les absences

## Recettes journalières
- [x] Configuration par périmètre (chauffeur/véhicule/global)
- [x] **Priorité : chauffeur > véhicule > global**
- [x] **Pas d'écrasement rétroactif** de l'historique
- [x] Génération des échéances journalières
- [x] Statuts : attendu / partiel / excédentaire / encaisse / retard

## Versements (paiements)
- [x] 4 modes de paiement (especes, Wave, Orange Money, autre Mobile Money)
- [x] **Plusieurs versements par jour additionnés**
- [x] Enregistrement avec référence/justificatif
- [x] **Double validation obligatoire**
- [x] **Première validation (caissier)**
- [x] **Deuxième validation (responsable financier)**
- [x] **Même utilisateur ne valide pas les deux étapes**
- [x] **En attente ≠ validée** (non comptabilisé)
- [x] Rejet avec motif obligatoire (opération conservée)
- [x] **Correction après rejet** relance le circuit de validation
- [x] Reçu PDF (logo NTL) et Excel

## Caisses individuelles
- [x] Caisse par caissier (**accès exclusif**)
- [x] **Ouverture à solde 0** (règle de gestion)
- [x] **Ne masque pas les mouvements antérieurs**
- [x] **Espèces et électroniques strictement séparés**
- [x] Clôture de caisse
- [x] **Écart de caisse détecté + alerte**
- [x] **Clôtures immuables et tracées**
- [x] Historique des sessions

## Tableau de bord & alertes
- [x] KPI financiers (attendues/enregistrées/validées/par méthode)
- [x] KPI opérationnels (chauffeurs, véhicules, retards, caisses)
- [x] Classement des caissiers
- [x] Comparaison par unité
- [x] Évolution 30 jours
- [x] **8 types d'alertes**
- [x] Marquage des alertes comme lues

## Rapports
- [x] 13 types de rapports
- [x] Export **PDF** et **Excel**
- [x] Reçus avec logo NTL
- [x] Scope respecté par rôle (caissier/unité)

## Administration
- [x] Gestion des utilisateurs et rôles
- [x] Paramètres entreprise
- [x] **Sauvegarde** (création + téléchargement)
- [x] **Restauration sécurisée** (copie pré-restore + réinit. connexion)

## Mobile / PWA
- [x] Manifest web app manifest
- [x] Service worker (installable Android/iPhone, offline shell)
- [x] Interface responsive (mobile + desktop)

## Tests automatisés
- [x] Suite `scripts/run-tests.js` — **78 vérifications, 100 % réussis**
