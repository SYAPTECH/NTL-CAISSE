# NTL GESTION CAISSE — Notice Courte d'Utilisation

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**

## Accès

L'application est accessible depuis **tout appareil** (ordinateur, tablette,
smartphone Android/iPhone) via son URL web, et est **installable** en PWA
(menu « Installer l'application »).

## Identifiants

| Rôle | Identifiant | Mot de passe |
|------|-------------|--------------|
| **Administrateur** | `admin` | `Admin@ntl!2026` |
| Direction NTL | `direction` | `Direction@ntl!2026` |
| Responsable financier | `financier` | `Financier@ntl!2026` |
| Caissier | `caissier1` | `Caisse@ntl!2026` |
| Caissier | `caissier2` | `Caisse@ntl!2026` |
| Responsable unité | `resp1` | `Resp@ntl!2026` |
| Responsable unité | `resp2` | `Resp@ntl!2026` |

> **Les chauffeurs n'ont pas accès à l'application.**
> **Changer les mots de passe après le premier déploiement.**

## Démarrage

1. Se connecter avec l'identifiant et le mot de passe.
2. La navigation s'affiche selon le rôle.

## Points clés à retenir

### Versements (double validation obligatoire)
- **Caissier** : enregistre un versement → **Valider caisse** (1ʳᵉ validation).
- **Responsable financier** : **Valider définitif** (2ᵉ validation) → la recette
  est alors comptabilisée définitivement.
- Un même utilisateur ne valide pas les deux étapes.
- **Rejet** = motif obligatoire. **Correction** relance la validation.

### Caisses
- **Solde d'ouverture = 0** (règle de gestion, ne touche jamais les recettes
  des jours précédents).
- **Espèces et électronique strictement séparés.**
- **Clôture** : saisir le montant compté → écart ≠ 0 déclenche une alerte.
- Les clôtures sont immuables et tracées.

### Synchronisation hors ligne
- Si coupure Internet : saisie possible en **mode hors ligne** (mise en file).
- Au retour d'Internet : **synchronisation automatique** vers la base centrale.
- Aucune perte de données ; les doublons sont ignorés.

### Alertes & rapports
- **Alertes** : 8 types (retards, attentes, écarts, caisses non clôturées…).
- **Rapports** : 13 types, export **PDF / Excel**.

### Sécurité
- **Journal d'audit** immuable (toutes les actions tracées).
- Permissions vérifiées côté serveur.
- **Sauvegardes** automatiques quotidiennes + restauration possible.

## Support

SYAPTECH — pour toute assistance technique.
