# syntax=docker/dockerfile:1
# ============================================================
# NTL CAISSE — Dockerfile pour Render (plan gratuit)
# ============================================================
# Un seul service web : Express sert l'API (/api/*) ET le
# frontend statique (client/dist) en un processus.

# ---- Étape de build ----
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Outils de compilation pour better-sqlite3 (module natif)
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Dépendances serveur (racine) — better-sqlite3 compile au build
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

# Dépendances + build client (Vite nécessite les devDependencies)
COPY client/package.json client/package-lock.json* ./client/
RUN cd client && npm install
# Copier les sources du client (index.html, vite.config.js, src/, public/)
COPY client/ ./client/
RUN cd client && npm run build

# ---- Étape de runtime ----
FROM node:22-bookworm-slim AS runtime
WORKDIR /app

# Copier les dépendances (binaire natif better-sqlite3 déjà compilé)
COPY --from=build /app/node_modules ./node_modules
# Frontend buildé (statique, servi par Express)
COPY --from=build /app/client/dist ./client/dist
COPY package.json ./
COPY server ./server
COPY deploy/entrypoint-render.sh ./deploy/entrypoint-render.sh
RUN chmod +x deploy/entrypoint-render.sh

# Dossiers de données (SQLite + uploads + backups)
RUN mkdir -p /app/data/uploads /app/data/backups

ENV NODE_ENV=production
EXPOSE 10000

# Render injecte PORT=10000 ; config.js priorise process.env (dotenv ne
# écrase pas une variable déjà définie par l'environnement).
CMD ["./deploy/entrypoint-render.sh"]
