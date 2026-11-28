# NTL GESTION CAISSE — Documentation Technique

**Client** : NDAW TRANSPORTS LOGISTIQUE (NTL)
**Développeur** : SYAPTECH
**Date** : 2026-11-27

## 1. Architecture

```
┌─────────────────────────────────────────────┐
│  Navigateur (Android / iPhone / Desktop)     │
│  ══════════════════════════════════════════ │
│  React + Vite (PWA installable, offline)     │
└───────────────┬─────────────────────────────┘
                │ HTTPS / REST / JSON
┌───────────────▼─────────────────────────────┐
│  nginx (reverse proxy, TLS, HSTS)           │
├─────────────────────────────────────────────┤
│  Node.js + Express (API REST)               │
│  ══════════════════════════════════════════ │
│  JWT · bcrypt · helmet · rate-limit · audit │
└───────────────┬─────────────────────────────┘
                │
┌───────────────▼─────────────────────────────┐
│  SQLite (better-sqlite3) — WAL, FK ON, ACID │
│  Base : data/ntl-caisse.db                  │
└─────────────────────────────────────────────┘
```

## 2. Stack technique

| Couche | Technologie | Notes |
|--------|-------------|-------|
| Frontend | React 18 + Vite 8 | SPA, PWA (manifest + service worker), installable Android/iPhone |
| Routage | React Router | navigation rôle-scoped |
| Backend | Node.js 20 + Express | REST API |
| Base | **SQLite** (better-sqlite3) | WAL, clés étrangères, transactions ACID |
| Auth | JWT (accès + refresh) | refresh haché SHA-256 en DB |
| Sécurité | bcrypt, helmet, rate-limit | permissions côté serveur |
| Export | pdfkit (PDF), exceljs (XLSX) | reçus + rapports avec logo NTL |
| Reverse proxy | nginx | HTTPS Let's Encrypt, HSTS |

### Adaptation technique documentée
Le cahier des charges recommandait **PostgreSQL**. PostgreSQL n'étant pas
disponible dans l'environnement de déploiement, **SQLite** a été retenu via
`better-sqlite3` :
- Base file réelle, **WAL** (concurrent reads), **clés étrangères actives**,
  **transactions ACID**, synchronisation FULL.
- Le schéma relationnel est invariant ; une migration vers PostgreSQL reste
  possible (les requêtes SQL standard sont compatibles).
- Documenté ici conformément à l'obligation de traçabilité des adaptations.

## 3. Structure du projet

```
ntl-caisse/
├── server/
│   └── src/
│       ├── config.js              # Config central (port, secrets, devise)
│       ├── db/
│       │   ├── database.js        # Connexion SQLite + migrations versionées
│       │   └── migrations/        # 001_init.sql, 002...
│       ├── middleware/
│       │   ├── auth.js            # authenticate, requireRole, requirePermission
│       │   └── error.js           # 404 + handler d'erreur centralisé
│       ├── services/
│       │   ├── businessRules.js   # Règles métier (recettes, échéances, audit)
│       │   ├── alerts.js          # 8 types d'alertes + supervision
│       │   ├── pdf.js             # Génération PDF (logo NTL)
│       │   ├── excel.js           # Génération Excel
│       │   └── backup.js          # Sauvegarde/restauration
│       ├── routes/                # 14 modules API
│       ├── seed/seed.js           # Semence démo/prod
│       ├── app.js                 # App Express + supervision
│       └── index.js               # Point d'entrée
├── client/                       # React + Vite PWA
│   ├── src/
│   │   ├── App.jsx               # Routeur + Layout + auth
│   │   ├── api.js                # Client API (token, refresh)
│   │   ├── theme.css             # Design system
│   │   ├── components/ui.jsx     # Composants partagés
│   │   └── pages/                # 15 pages
│   └── public/                   # Manifest, sw.js, icon
├── scripts/
│   ├── run-tests.js              # Suite de 30 scénarios (78 checks)
│   └── test-all.sh               # Reset DB + serveur + tests
├── deploy/                      # Artefacts déploiement
└── docs/                        # Documentation
```

## 4. Modèle de données (tables principales)

- `roles`, `users` — authentification et rôles (5 rôles, chauffeur exclu)
- `units` — unités opérationnelles
- `drivers` — registre chauffeurs (historique non supprimable)
- `vehicles` — parc automobile + affectation courante
- `vehicle_assignments` — historique complet des affectations (remplacements)
- `driver_rest_days`, `absence_requests` — repos et absences
- `daily_targets` — configuration recettes journalières (priorité chauffeur→véhicule→global)
- `daily_collections` — échéances journalières générées
- `payments` — versements (méthode, statut, caisse)
- `payment_validations` — trace double validation (première/deuxième/rejet/correction)
- `cash_registers`, `cash_sessions`, `cash_movements`, `cash_closures` — caisses
- `receipts` — reçus
- `notifications` — alertes (8 types)
- `audit_logs` — journal d'audit immuable
- `settings` — paramètres entreprise (key-value)

## 5. Rôles et permissions

| Rôle | Capacités |
|------|-----------|
| **Administrateur** | Toutes les modules, utilisateurs, sauvegardes, audit, paramètres |
| **Direction NTL** | Supervision complète (dashboard, rapports, alertes) |
| **Responsable financier** | Validation définitive des versements, caisses, rapports |
| **Caissier** | Sa caisse uniquement, enregistrement + 1ère validation versements |
| **Responsable d'unité** | Gestion opérationnelle (chauffeurs, véhicules, affectations, repos) — **pas de validation financière** |
| **Chauffeur** | **Aucun accès** à l'application |

Les permissions sont vérifiées **côté serveur** (middleware `requireRole`/`requirePermission`), pas seulement masquées en UI.

## 6. Règles métier critiques (implémentées)

1. **Double validation obligatoire** — un versement passe `enregistre → valide_caissier → en_attente_validation → valide`. Même utilisateur ne valide pas les deux étapes. Rejet nécessite un motif. Correction relance le circuit.
2. **Caisses** — solde d'ouverture forcé à 0 (ne masque jamais les mouvements antérieurs). Espèces et électronique strictement séparés. Clôture immuable et tracée. Écart → alerte.
3. **Remplacement & attribution** — deux chauffeurs sur un même véhicule la même journée attribuent correctement la recette via les affectations actives.
4. **Rest days** — 2 jours/semaine ; véhicule réaffectable pendant les jours de repos ; pas de double affectation ; pas d'alerte sur repos approuvé.
5. **Recettes journalières** — priorité chauffeur → véhicule → global ; jamais d'écrasement rétroactif de l'historique.

## 7. API (points d'entrée principaux)

```
POST   /api/auth/login|logout
GET    /api/auth/me

GET/POST /api/users          GET /api/users/roles
GET/POST /api/units
GET/POST /api/drivers        GET /api/drivers/:id (historique)
GET/POST /api/vehicles       GET /api/vehicles/:id (historique)
POST   /api/assignments      POST /api/assignments/:id/close
GET/POST /api/rest-days/rest-days   POST /:id/decide
GET/POST /api/rest-days/absences    POST /:id/decide
GET/POST /api/targets        GET /api/targets/collections
GET    /api/payments         GET /api/payments/stats
POST   /api/payments         POST /api/payments/:id/first-validation
                           POST /api/payments/:id/final-validation
                           POST /api/payments/:id/reject
                           PUT  /api/payments/:id/correct
                           GET  /api/payments/:id/receipt
GET/POST /api/cash/sessions  POST /api/cash/sessions/:id/close
GET    /api/dashboard        /api/dashboard/cashiers|units|vehicles|evolution
GET    /api/reports/types    GET /api/reports/:type  /pdf /xlsx
GET    /api/alerts           POST /api/alerts/:id/read
GET    /api/settings         PUT  /api/settings/:key
GET    /api/audit
GET/POST /api/backups        POST /api/backups/:id/restore
```

## 8. Supervision

Un job tourne toutes les minutes : génère les échéances du jour, vérifie les
caisses non clôturées, calcule les retards, émet un rapport journalier automatique
à l'heure configurable (`daily_report_hour`).

## 9. Tests

Suite automatisée `scripts/run-tests.js` : **30 scénarios, 78 vérifications,
100 % réussis** (`bash scripts/test-all.sh`). Couverture détaillée dans
`docs/05-RAPPORT-DE-TEST.md`.
