# NTL GESTION CAISSE — Accès application

**Application** : NTL GESTION CAISSE
**Développeur** : SYAPTECH
**URL de production** : https://ntl-caisse.onrender.com
**Base de données** : SQLite (mode WAL, transactions ACID)

---

## 1. Comptes utilisateurs (identifiants et mots de passe)

Ces comptes sont créés automatiquement par le seed de l'application.

| Profil | Identifiant | Mot de passe | Rôle / Permissions |
|---|---|---|---|
| Administrateur | `admin` | `Admin@ntl!2026` | Gestion complète : utilisateurs, rôles, chauffeurs, véhicules, unités, caisses, rapports, sauvegardes, paramètres |
| Directeur d'exploitation | `direction` | `Direction@ntl!2026` | Consultation dashboards, statistiques, rapports de synthèse |
| Comptable / responsable financier | `financier` | `Financier@ntl!2026` | Validation des versements, suivi des caisses, rapports, exports |
| Caissier 1 (Marie Ndao) | `caissier1` | `Caisse@ntl!2026` | Enregistrement des versements, ouverture/clôture de caisse, historique |
| Caissier 2 (Ibrahima Sow) | `caissier2` | `Caisse@ntl!2026` | Enregistrement des versements, ouverture/clôture de caisse, historique |
| Responsable unité 1 (Ousmane Ndiaye) | `resp1` | `Resp@ntl!2026` | Consultation et validation des opérations de l'unité 1 |
| Responsable unité 2 (Aminato Tall) | `resp2` | `Resp@ntl!2026` | Consultation et validation des opérations de l'unité 2 |
| PDG | `pdg` | `Pdg@ntl!2026` | Vue de synthèse en lecture seule (tableaux de bord, indicateurs) |

**Note** : à la première connexion, l'application demande la modification du mot de passe
(mécanisme `must_change_password`). Les mots de passe ci-dessus sont ceux de départ
fournis par le seed — à conserver dans un endroit sûr et à changer lors de la première
connexion si souhaité.

---

## 2. Moyens de paiement valides

- `especes` — Espèces
- `wave` — Wave
- `orange_money` — Orange Money
- `autre_mobile` — Autre paiement mobile

---

## 3. Accès technique

- **Dépôt GitHub** : https://github.com/SYAPTECH/NTL-CAISSE
- **API de santé** : `GET https://ntl-caisse.onrender.com/api/health`
- **Sauvegarde manuelle** : `POST https://ntl-caisse.onrender.com/api/backups/sync`
  - Header obligatoire : `X-Backup-Token: ntl-backup-7f3a91c8e5b24d6a`
  - Crée la sauvegarde SQLite et la synchronise sur GitHub (branche `backups`).
- **Liste des sauvegardes** : `GET https://ntl-caisse.onrender.com/api/backups` (administrateur)
- **Restauration** : `POST https://ntl-caisse.onrender.com/api/backups/restore` (administrateur)

---

## 4. Sauvegarde automatique

- **UptimeRobot** (monitor `804843431`) : déclenche la sauvegarde **tous les jours à 02:00**
  via `POST /api/backups/sync`.
- **Synchronisation** : chaque sauvegarde est poussée sur **GitHub** (branche `backups` du
  repo `SYAPTECH/NTL-CAISSE`) — stockage persistant, gratuit, indépendant de Render.
- **Rétention** : 30 sauvegardes conservées (rotation automatique).
- **Keep-alive** : monitor UptimeRobot `804840073` sur `/api/health` (5 min) — **UP**.

---

## 5. Multi-utilisateurs

L'application est conçue pour un usage **multi-utilisateurs simultanés** sur plusieurs
appareils : base SQLite en mode WAL + transactions ACID, limitation de débit par IP réelle
de chaque utilisateur (`trust proxy` activé). Aucune limitation d'appareil ou de session.

**SYAPTECH**
