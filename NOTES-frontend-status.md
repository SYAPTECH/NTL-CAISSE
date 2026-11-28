# NTL GESTION CAISSE — Statut global (après phase déploiement/sécurité)

## État : COMPLET — tout livré et vérifié

### Backend
- **78/78 tests verts** (`bash scripts/test-all.sh`)
- 14 modules API, JWT, bcrypt, helmet, rate-limit, audit immuable
- Règles critiques : double validation, caisse solde 0 + cash/électronique séparés,
  remplacement attribution correcte

### Frontend (React + Vite PWA)
- **15 pages**, build OK (41 modules), PWA installable Android/iPhone
- Navigation rôle-scoped, design system clair/sombre
- Tous les champs alignés avec l'API (paymentMethod, transaction_ref, etc.)
- `GET /payments/:id` enrichi avec `validations[]`

### Déploiement & sécurité (`deploy/`)
- `.env.production.example` — secrets/prod
- `nginx-ntl-caisse.conf` — reverse proxy HTTPS Let's Encrypt + HSTS
- `ntl-caisse.service` — systemd (ProtectSystem=strict, NoNewPrivileges)
- `deploy.sh` — déploiement automatisé (déps + build + service + santé)
- `backup.sh` — sauvegarde + rotation 14 jours
- **Vérifié** : le serveur Node sert le client buildé statiquement + API sur
  le même port (mode production, sans proxy Vite) — index.html, assets, manifest,
  sw.js, icon, fallback SPA tous 200

### Documentation (`docs/`) — 7 livrables
01 Documentation technique · 02 Manuel utilisateur · 03 Guide d'installation
04 Sauvegarde & restauration · 05 Rapport de test · 06 Fonctionnalités testées
07 Formation utilisateurs

### Séparation démo/réel
- Prod : `data/ntl-caisse.db` ; Démo : `data/ntl-caisse.demo.db` (fictive, séparée)

### Serveurs actifs (preview)
- API : port 3000 (start_process "API server")
- Front : port 5173 (start_process "App web")

### Comptes
admin/Admin@ntl!2026 · direction/Direction@ntl!2026 · financier/Financier@ntl!2026
· caissier1|caissier2/Caisse@ntl!2026 · resp1|resp2/Resp@ntl!2026
(à changer en production)
