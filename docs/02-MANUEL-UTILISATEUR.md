# NTL GESTION CAISSE — Manuel Utilisateur

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**

NTL GESTION CAISSE est l'application de gestion financière et opérationnelle de NTL.
Elle permet d'enregistrer les recettes des chauffeurs, de gérer les caisses,
d'effectuer la double validation des versements et de produire les rapports.

> ⚠ **Les chauffeurs n'ont pas accès à cette application.** Elle est réservée
> au personnel interne (administration, direction, financier, caissiers,
> responsables d'unités).

## 1. Connexion

1. Ouvrir l'application (URL installée ou navigateur).
2. Entrer **identifiant** et **mot de passe**.
3. Cliquer **Se connecter**.

La navigation s'affiche selon votre rôle.

## 2. Rôles et ce que vous pouvez faire

### Administrateur
Toutes les modules : gestion des utilisateurs, sauvegardes, journal d'audit,
paramètres, supervision complète.

### Direction NTL
Tableau de bord de supervision, alertes, rapports, comparaisons (caissiers,
unités, véhicules).

### Responsable financier / Comptabilité
- **Validation définitive** des versements (2ᵉ validation obligatoire).
- Gestion des caisses, rapports financiers.
- Rejet d'un versement (motif obligatoire) et régularisation.

### Caissier
- Gérer **sa propre caisse uniquement** (pas l'accès aux caisses des autres).
- Enregistrer des versements de recettes.
- **1ʳᵉ validation** des versements qu'il a enregistrés.

### Responsable d'unité
- Chauffeurs, véhicules, affectations, repos & absences.
- **Pas de validation financière**.

## 3. Enregistrer un versement (caissier)

1. Aller dans **Versements** → **+ Enregistrer**.
2. Choisir le **chauffeur**, éventuellement le **véhicule**.
3. Saisir **date**, **montant**, **méthode** (Espèces / Wave / Orange Money /
   Autre Mobile Money) et **référence**.
4. Enregistrer → le versement passe à **ENREGISTRÉ**.
5. Cliquer **Valider caisse** (1ʳᵉ validation) → **EN ATTENTE**.

> Une opération n'est comptabilisée **définitivement** qu'après la
> **validation financière** (2ᵉ validation par le responsable financier).

## 4. Validation financière (responsable financier)

1. Aller dans **Versements**, filtrer **En attente validation**.
2. Cliquer **Détail** → **Valider définitif**.
3. Le versement passe à **VALIDÉ** et est comptabilisé.

**Règles :**
- Un même utilisateur ne peut valider les deux étapes.
- Un versement déjà **validé** ne peut être rejeté (régularisation uniquement).
- Le **rejet** exige un **motif** (fenêtre de saisie obligatoire).
- La **correction** d'un versement rejeté relance le circuit complet de validation.

## 5. Caisses

1. Aller dans **Caisses**.
2. **Ouvrir la caisse** — le solde d'ouverture est **toujours 0** (règle de gestion,
   ne modifie jamais les recettes des jours précédents).
3. Les versements de la session s'affichent, **espèces et électroniques séparés**.
4. **Clôturer la caisse** — saisir le **montant compté** (espèces en caisse).
   - Écart = 0 : clôture validée, aucune alerte.
   - Écart ≠ 0 : clôture validée **+ alerte écart** (traçabilité obligatoire).

> Les espèces ne sont jamais mélangées aux paiements électroniques.
> Les clôtures sont immuables et consultables dans l'historique.

## 6. Affectations & remplacements

1. **Affectations** → **+ Affecter** un véhicule à un chauffeur.
2. Pour un remplacement : **clôturer** l'affectation en cours, puis affecter
   le nouveau chauffeur.
3. **Historique complet** consultable sur chaque chauffeur et véhicule.

**Règle :** un véhicule ne peut avoir deux affectations actives simultanées.
La recette d'une journée avec deux chauffeurs sur un même véhicule est
correctement attribuée à chacun via les plages d'affectation.

## 7. Jours de repos & absences

- **Repos & absences** → **Jours de repos** : enregistrer un repos
  (demande à valider ou repos prévu).
- **Accepter** ou **refuser** (refus = motif obligatoire).
- Un repos approuvé : pas d'objectif de recette, pas d'alerte de retard.
- Le véhicule peut être réaffecté pendant le jour de repos.

## 8. Recettes journalières & échéances

1. **Recettes & échéances** → **Configurer** une recette journalière
   (périmètre : chauffeur > véhicule > global).
2. **Générer / recalculer** les échéances du jour.
3. Consulter le statut : attendu / partiel / excédentaire / encaisse / retard.

**Règle :** la priorité est chauffeur > véhicule > global. Les anciennes
configurations ne sont jamais écrasées rétroactivement.

## 9. Tableau de bord

**Tableau de bord** : recettes attendues / enregistrées / validées, totaux par
méthode de paiement, indicateurs opérationnels (chauffeurs actifs, véhicules,
retards, caisses ouvertes), classement des caissiers et comparaison des unités,
évolution sur 30 jours.

## 10. Alertes

**Alertes** : 8 types — retards de recettes, validations en attente, rejets,
caisses non clôturées, écarts de caisse, véhicules sans chauffeur, chauffeurs
inactifs, absences consécutives. Marquer comme lue / consultée.

## 11. Rapports

**Rapports** : choisir le **type** et la **date**, aperçu en tableau,
export **PDF** ou **Excel** (13 types : journalier général, par caissier, par
unité, par chauffeur, par véhicule, par moyen de paiement, clôtures, écarts,
attentes, retards, hebdo, mensuel, annulations).

## 12. Journal d'audit

**Journal d'audit** : trace immuable de toutes les actions sensibles
(connexions, créations, validations, rejets, corrections, clôtures,
configurations). Consultable, **non modifiable** par les utilisateurs normaux.

## 13. Sauvegardes (administrateur)

**Sauvegardes** → **Créer une sauvegarde**. Télécharger ou **restaurer**
(opération irréversible pour le contenu actuel — une copie de sécurité du
fichier existant est conservée avant restauration).

## 14. Paramètres

**Paramètres** : nom de l'entreprise, devise, heure du rapport, recette globale.
Modifications tracées dans l'audit.

## 15. Bonnes pratiques

- **Ne jamais** partager son identifiant.
- **Changer** le mot de passe au premier accès.
- Ne valider définitivement qu'après vérification physique/conformité.
- Conserver les reçus PDF des versements importants.
- Vérifier régulièrement les **alertes**.
- Les chauffeurs ne doivent **pas** tenter de se connecter.
