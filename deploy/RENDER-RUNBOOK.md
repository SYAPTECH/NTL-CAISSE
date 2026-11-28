# NTL GESTION CAISSE — Déploiement sur Render (gratuit)

**Choix d'hébergement : Render (plan gratuit)**

> **Contexte** : Oracle Cloud est bloqué au Sénégal ; Google Cloud refuse la
> carte prépayée. Render est choisi car il **n'exige pas de carte** pour le plan
> gratuit et permet de déployer un vrai serveur Node.js.

## ⚠️ Limite importante à comprendre (transparence)

**Render (plan gratuit) se met en veille au bout de 15 minutes sans requête.**
C'est une règle plateforme **non configurable** : il n'existe **aucun réglage
« unsleep »** sur le plan gratuit. Seul un service **payant** ($7/mois) est
« always-on » garanti.

**Ce que nous faisons pour maximiser la disponibilité (le maximum légitime) :**
un **keep-alive** envoie une requête réelle vers le serveur **toutes les ~5
minutes**. Render considère ces requêtes comme une activité → le service reste
**chaud** et **ne se met pratiquement jamais en veille**. C'est la méthode
légitime standard (pas un contournement). Le service est **disponible à
tout moment** dans la pratique, avec un démarrage à froid (~30-60 s) en cas de
micro-veille exceptionnelle.

## 📊 Ce qu'on obtient sur Render gratuit

| Élément | État |
|---|---|
| Service web Node.js (Express, API + frontend) | ✅ |
| HTTPS automatique | ✅ |
| Domaines personnalisés | ✅ (gratuit, TLS inclus) |
| Carte requise | ❌ **pas de carte** |
| RAM | 512 Mo |
| Disque | **éphèmere** (voir note données) |
| Keep-alive (anti-veille) | ✅ via UptimeRobot |

## ⚠️ Note sur les données (important pour une caisse)

Le disque Render gratuit est **éphèmere** :
- Les données SQLite **survivent** aux mises en veille (le conteneur est
  juste suspendu, pas recréé).
- Les données sont **perdues lors d'un redéploiement ou redémarrage**.

**Protection :**
- Le serveur **ne doit pas être redéployé** inutilement.
- Avant chaque redéploiement, exporter une sauvegarde (route `/api/backups`).
- Le point d'entrée **initialise automatiquement** la base au premier
  déploiement (seed idempotente : comptes par défaut, rôles, structure).

## Architecture

```
Internet (HTTPS)
    │
    ▼
Render (plan gratuit) — service web « ntl-caisse »
  ┌─────────────────────────────────────┐
  │ Node.js / Express (un seul processus)│
  │   ├── /api/*  → API (auth, caisse…)  │
  │   └── /       → frontend React       │
  │ data/ntl-caisse.db (SQLite)          │
  └─────────────────────────────────────┘
    ↑ keep-alive : UptimeRobot ping /api/health toutes les 5 min
```

## Étapes de déploiement

### 1. Mettre le projet sur GitHub (requis par Render)

Render déploie depuis GitHub. Il faut un **compte GitHub gratuit** et y
pousser le projet.

1. Créer un compte GitHub gratuit : **https://github.com/signup**
2. Créer un nouveau dépôt (vide) : **https://github.com/new**
3. Dans le projet local, initialiser Git et pousser :

```bash
cd ntl-caisse
git init
git add -A
git commit -m "NTL GESTION CAISSE — déploiement Render"
git branch -M main
git remote add origin https://github.com/<VOTRE-NOM>/<NOM-REPO>.git
git push -u origin main
```

> Le `.env.production` et les secrets **ne sont pas poussés** (le
> `.dockerignore` les exclut). Les variables d'environnement sont fournies
> par Render via `render.yaml`.

### 2. Déployer sur Render

1. Se connecter à **https://render.com** (compte gratuit, pas de carte).
2. Cliquer sur **« New + → New Web Service »**.
3. Choisir **« Connect GitHub »** → sélectionner le dépôt créé.
4. Render détecte automatiquement le **Dockerfile** → cliquer **« Deploy »**.
5. Render construit et déploie (quelques minutes).
6. À la fin, Render donne une **URL** :
   `https://ntl-caisse-<xxx>.onrender.com`

**Vérifier** : ouvrir `https://ntl-caisse.onrender.com/api/health`
→ doit répondre `{"ok":true,"app":"NTL GESTION CAISSE","developer":"SYAPTECH"}`.

### 3. Configurer le keep-alive (anti-veille) — étape CRITIQUE

**✅ ACTIF — 28/11/2026 — Monitor ID `804840073`**

C'est ce qui maintient le serveur **actif 24h/24** sur le plan gratuit.

Le monitor a été créé **via l'API UptimeRobot v3** (token API fourni par
l'utilisateur). Configuration effective :

| Champ | Valeur |
|---|---|
| **Monitor ID** | `804840073` |
| **Monitor Type** | **KEYWORD** |
| **Monitor URL** | `https://ntl-caisse.onrender.com/api/health` |
| **Friendly Name** | `ntl-caisse.onrender.com` |
| **Check Interval** | **300 s (5 min)** (délai < 15 min de veille de Render) |
| **Monitor Keyword** | `NTL GESTION CAISSE` |
| **Keyword Type** | **ALERT_NOT_EXISTS** (le monitor est UP tant que le keyword est présent ; alerte si le keyword disparaît ou erreur HTTP) |
| **HTTP Method** | GET |
| **Success codes** | 2xx |
| **Status** | **UP** (vérifié via API) |

**Commande utilisée (référence) :**

```bash
curl -X POST https://api.uptimerobot.com/v3/monitors \
  -H "Authorization: Bearer u3983633-dc5cb16ba508ca2c84fd443d" \
  -H "Content-Type: application/json" \
  -d '{
    "friendlyName": "ntl-caisse.onrender.com",
    "type": "KEYWORD",
    "url": "https://ntl-caisse.onrender.com/api/health",
    "interval": 300,
    "keywordType": "ALERT_NOT_EXISTS",
    "keywordValue": "NTL GESTION CAISSE",
    "keywordCaseType": 0,
    "successHttpResponseCodes": ["2xx"],
    "timeout": 30,
    "assignedAlertContacts": [{"alertContactId": 9091969, "threshold": 0, "recurrence": 0}]
  }'
```

> ⚠️ **Notes techniques importantes :**
> - **Le type de monitor ne peut pas être modifié après création**
>   (« Monitor type cannot be changed after creation ») → si un keyword
>   `ALERT_EXISTS` a été créé, il faut **recréer** le monitor.
> - `ALERT_EXISTS` = alerte **si** le keyword est trouvé → **inverse** de
>   l'objectif. Le keep-alive correct est **`ALERT_NOT_EXISTS`** (UP = keyword présent).
> - **Token valide** fourni : `u3983633-dc5cb16ba508ca2c84fd443d`
>   (utilisateur `3983633`). Le token `m804839979-…` fourni est **invalide** (401).

> ✅ **Vérification** : après activation, dans UptimeRobot le statut doit être
> **UP**. Une requête `curl https://ntl-caisse.onrender.com/api/health` doit
> retourner `{"ok":true,"app":"NTL GESTION CAISSE","developer":"SYAPTECH"}`.

> ⚠️ Sans ce keep-alive, le serveur se mettrait en veille au bout de 15 min
> d'inactivité et subirait un démarrage à froid à chaque demande. Le
> keep-alive est **obligatoire** pour la disponibilité continue.

### 4. Comptes de test (identifiant = username)

Après le premier déploiement (seed automatique), les comptes existants :

| Identifiant | Mot de passe | Rôle |
|---|---|---|
| `admin` | `Admin@ntl!2026` | Administrateur |
| `direction` | `Direction@ntl!2026` | Direction |
| `financier` | `Financier@ntl!2026` | Financier |
| `caissier1` | `Caisse@ntl!2026` | Caissier |
| `resp1` | `Resp@ntl!2026` | Responsable d'unité |

> Ces comptes sont ceux du seed de démonstration. **Pour la production,
> changez les mots de passe** (admin → profile → mot de passe) et créez vos
> propres comptes via l'interface.

### 5. Domaines personnalisés + HTTPS (après acquisition du domaine)

1. Dans Render : service → **Settings → Domains → Add domain**.
2. Entrer `ntlcaisse.com` (et `www.ntlcaisse.com`).
3. Dans votre registraire de domaine, pointer les **A/AAAA** vers l'IP de
   Render (ou **CNAME** vers `ntl-caisse-<xxx>.onrender.com`).
4. Render configure **automatiquement le HTTPS (Let's Encrypt)**.

En attendant l'acquisition du domaine, le lien `onrender.com` fonctionne
déjà en HTTPS.

## Déploiement futur (mise à jour)

- Toujours pousser vers GitHub → Render **redéploie automatiquement**
  (`autoDeploy: true`).
- **AVANT** tout redéploiement : exporter une sauvegarde via `/api/backups`
  (le disque est éphèmere : les données sont perdues au redéploiement).
- Après redéploiement, la base est réinitialisée (seed) si elle était vide.

## Si une disponibilité 24/7 garantie + données persistantes sont indispensables

Le plan **gratuit** Render est très bon avec le keep-alive, mais ne peut
garantir une absence totale de veille (plateforme) ni un stockage persistant.
Si vous avez ultérieurement une **carte de banque classique** (non prépayée),
les options **garanties 24/7 + données persistantes** sont :
- **Google Cloud Always Free** (1 vCPU/1 Go, root, persistant, 24/7) — tout
  est déjà préparé (`install-gcp.sh`, `GOOGLE-CLOUD-RUNBOOK.md`).
- **Render payant** ($7/mois, always-on + disque persistant).
