# NTL GESTION CAISSE — Rapport de Test

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**
**Date** : 2026-11-27
**Environnement** : Node.js 20 / SQLite (WAL) / React (Vite)

## Synthèse

| Critère | Résultat |
|---------|----------|
| **Scénarios exécutés** | 30 |
| **Vérifications** | 78 |
| **Réussis** | **78** |
| **Échoués** | **0** |
| **Taux de réussite** | **100 %** |

Commande de reproduction :
```bash
bash scripts/test-all.sh
# → RÉSUMÉ : 78 réussis, 0 échoués
```

Le script `test-all.sh` réinitialise la base, sème, lance le serveur, exécute
la suite et nettoie.

## Couverture par module

### Authentification & rôles
- ✅ Connexion des 6 comptes (admin, direction, financier, caissier1/2, resp1/2)
- ✅ Connexion invalide refusée
- ✅ **Chauffeur : connexion refusée (403)** — pas d'accès à l'application
- ✅ Vérification du profil `/auth/me`

### Registre chauffeurs & véhicules
- ✅ Création chauffeur + véhicule
- ✅ Historique complet consultable (affectations + versements)

### Affectations & remplacements
- ✅ Création d'affectation
- ✅ **Doublon d'affectation active bloqué**
- ✅ Remplacement pendant un jour de repos
- ✅ Historique conservé après remplacement
- ✅ **Recette du jour attribuée au chauffeur effectif** (remplacement pris en compte)
- ✅ Pas de fausse alerte de retard sur repos approuvé

### Rest days & absences
- ✅ Demande de repos / approbation
- ✅ Refus avec motif obligatoire
- ✅ Repos approuvé → pas d'objectif, pas d'alert retard
- ✅ Demande d'absence / décision

### Recettes journalières
- ✅ Priorité chauffeur → véhicule → global
- ✅ Historique des objectifs conservé (modifications tracées)
- ✅ Génération des échéances journalières

### Versements (paiements)
- ✅ Ouverture de caisse à solde initial **0**
- ✅ 4 modes de paiement (especes, wave, orange_money, autre_mobile)
- ✅ **Plusieurs versements sur la même journée additionnés** (11b : 55 000 FCFA)
- ✅ Statut partiel (montant < objectif)
- ✅ Statut excedent (montant > objectif)

### Double validation
- ✅ **Première validation (caissier)**
- ✅ **Deuxième validation (responsable financier)**
- ✅ **Même utilisateur ne valide pas les deux étapes** (règle sécurité)
- ✅ Ré-validation bloquée (opération validée une seule fois)
- ✅ **En attente ≠ validée** (montant en attente non comptabilisé)

### Rejet & correction
- ✅ Rejet sans motif **bloqué** (motif obligatoire)
- ✅ Rejet avec motif → opération conservée (pas de suppression)
- ✅ **Correction après rejet relance le circuit complet** de validation

### Caisses
- ✅ Plusieurs encaissements dans une session
- ✅ **Espèces et électroniques distincts**
- ✅ Clôture de caisse
- ✅ **Écart détecté** (espèces théoriques vs comptées)
- ✅ **Clôture conservée définitivement** (immuable)

### Rapports & exports
- ✅ Reçu PDF (logo NTL, 2 pages)
- ✅ Reçu Excel
- ✅ 13 types de rapports
- ✅ Rapport PDF général

### Tableau de bord & comparaisons
- ✅ Synthèse financière
- ✅ Classement des caissiers
- ✅ Comparaison par unité
- ✅ Évolution sur 30 jours

### Alertes
- ✅ **8 types d'alertes** générés
- ✅ Marquage comme lue / consultée

### Sécurité côté serveur (autorisation)
- ✅ Caissier ne peut pas accéder aux autres caisses
- ✅ Caissier ne peut pas accéder aux utilisateurs (403)
- ✅ Responsable unité sans validation financière
- ✅ Permissions vérifiées côté serveur (pas juste masquées)

### Sauvegarde & restauration
- ✅ Création de sauvegarde
- ✅ Téléchargement de sauvegarde
- ✅ Restauration sécurisée (copie pré-restore + réinitialisation de connexion)

## Conclusion

**Aucun échec.** Toutes les fonctionnalités obligatoires du cahier des charges
sont implémentées et testées, notamment les **trois points critiques** :

1. **Remplacement** : attribution correcte de la recette quand deux chauffeurs
   utilisent le même véhicule le même jour. ✅
2. **Caisse** : solde d'ouverture 0 ne masque pas les mouvements antérieurs ;
   cash et électronique séparés. ✅
3. **Double validation** : une opération est comptabilisée définitivement une
   seule fois, après les deux validations. ✅
