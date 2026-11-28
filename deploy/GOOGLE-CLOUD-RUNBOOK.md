# NTL GESTION CAISSE — Déploiement sur Google Cloud (GCP) Always Free

**Choix d'hébergement : Google Cloud Platform (GCP) Always Free**

> **Pourquoi le changement ?** Oracle Cloud **ne permet pas l'inscription depuis le Sénégal**
> (restrictions géographiques). GCP est **accessible depuis le Sénégal**, offre un
> plan **gratuit à vie** avec **root complet**, et est adapté à NTL GESTION CAISSE.

## Le plan gratuit GCP (à vie, sans date d'expiration)

| Ressource | Valeur |
|---|---|
| VM | **1 instance e2-micro** (1 vCPU partagé, burst à 2 / **1 Go RAM**) |
| Disque | **30 Go** persistent HDD |
| Sortie réseau | 1 Go/mois |
| Accès | **root complet** |
| Régions éligibles | **obligatoire** : `us-central1`, `us-east1` ou `us-west1` |
| HTTPS | Let's Encrypt via nginx |

⚠️ **À savoir :**
- La VM gratuite **doit** être dans une région US (`us-*`). Elle ne se met **pas en veille**.
- **1 Go RAM** est serré mais suffisant pour NTL GESTION CAISSE (API ~80 Mo + nginx ~15 Mo).
- **1 Go/mois de sortie réseau** : pour une caisse locale à faible trafic, c'est suffisant.
- **Délai depuis le Sénégal** : la VM étant en région US, le délai est d'environ 150–200 ms.
  Utilisable, mais pas optimal. C'est le meilleur plan **gratuit à vie + root + 24h/24**
  accessible depuis le Sénégal.

## Architecture de déploiement

```
Internet (HTTPS)
    │
    ▼
VM GCP (Always Free, e2-micro, Ubuntu, région us-*)
  ┌─────────────────────────────────────┐
  │ nginx (proxy HTTPS, Let's Encrypt)  │  ← adresse web permanente HTTPS
  │   ├── /api/*  → Node :3000          │
  │   └── /       → client buildé       │
  ├─────────────────────────────────────┤
  │ PM2 (ntl-caisse-api)                │  ← redémarrage auto, anti-crash
  │ Node.js + Express + SQLite          │
  │ data/ntl-caisse.db (persistent)    │  ← base persistante
  ├─────────────────────────────────────┤
  │ Cron : supervise.sh (5 min)         │  ← health checks + récupération
  │ Cron : backup.sh (2h, rotation 14j) │  ← sauvegardes quotidiennes
  └─────────────────────────────────────┘
```

## Prérequis

1. Un **compte Google** (Gmail) — vous en avez probablement déjà.
2. Une **carte de crédit/débit** à votre nom pour la vérification (pas de débit).
3. Un **domaine** pointant vers l'IP de la VM (pour Let's Encrypt) — traité **après**
   le déploiement.

## Étapes de déploiement

### 1. Créer le compte Google Cloud (billing)

1. Aller sur **https://cloud.google.com/free**
2. Se connecter avec un compte Google (Gmail).
3. Cliquer sur **« Commencer gratuitement » / « Get started for free »**.
4. Choisir le pays = **Sénégal**, accepter les conditions.
5. Entrer la **carte** (vérification : gel temporaire de 0–1 $, libéré après).
6. Le compte billing est créé (avec 300 $ de crédit d'essai valable 90 jours —
   on n'utilisera **pas** ces crédits, on reste sur le plan **Always Free**).

### 2. Créer la VM Always Free (e2-micro)

Dans la console GCP (**console.cloud.google.com**) :

1. Cliquer sur la **hamburger (☰) → Compute Engine → VM instances → Create**.
2. **Nom** : `ntl-caisse`
3. **Région** : choisir **`us-central1`** (Iowa, généralement le mieux disponible).
   ⚠️ C'est **obligatoire** pour rester dans le gratuit.
4. **Machine type** : **e2-micro** (gratuit).
5. **OS** : **Ubuntu 22.04 LTS** (ou Debian 12).
6. **Disque** : **30 Go Standard** (HDD — **pas SSD**, pour rester gratuit).
7. **Réseau** :
   - Assurer qu'une **IP externe** est attribuée (par défaut).
   - Notez cette **IP publique** (on en aura besoin).
8. **Firewall** : cocher **HTTP** et **HTTPS** (et SSH si vous voulez, sinon on utilise
   un terminal web ou SSH par IP).
9. Cliquer sur **Create**. Patienter ~1 min jusqu'à **RUNNING**.

### 3. Se connecter à la VM

```bash
# Remplacez <IP-EXT> par l'IP publique de la VM
ssh ubuntu@<IP-EXT>
```

(Si vous n'avez pas de terminal local, GCP propose un **« SSH » intégré** dans la
console — cliquer sur **SSH** à côté de l'instance, ça ouvre un terminal web.)

### 4. Installer NTL GESTION CAISSE (installateur automatique)

Sur la VM, télécharger le paquet puis lancer l'installateur :

```bash
# 1) Télécharger le paquet depuis Google Drive (lien fourni dans le chat de déploiement),
#    et le stocker dans le répertoire courant.
#    Le fichier est nommé : ntl-caisse-package.tar.gz

# 2) Lancer l'installateur automatique
NTL_PACKAGE=/home/ubuntu/ntl-caisse-package.tar.gz \
NTL_DOMAIN=ntlcaisse.com \
bash install-gcp.sh
```

# Lancer l'installateur (domaine par défaut ntlcaisse.com, à adapter si différent)
NTL_PACKAGE=/home/ubuntu/ntl-caisse-package.tar.gz \
NTL_DOMAIN=ntlcaisse.com \
bash install-gcp.sh
```

L'installateur gère **automatiquement** :
- **Node 22 LTS** (binaire officiel), outils de build, deps serveur + build client
- **Permissions**, secrets (`JWT_SECRET`), base (seed)
- **PM2** (redémarrage auto + anti-crash)
- **nginx** + **HTTPS** (certbot)
- **Pare-feu** (ufw : 22, 80, 443) + **Cron** (supervision 5 min, backup 2 h)

> **Domaine** : certbot nécessite que `ntlcaisse.com` pointe vers l'IP de la VM.
> Si le DNS n'est pas actif, l'installateur l'indique — on relancera certbot après
> raccordement du domaine.

### 5. Vérification

```bash
curl -s https://ntlcaisse.com/api/health
# → {"ok":true,"app":"NTL GESTION CAISSE","developer":"SYAPTECH"}
```

## Pare-feu / sécurité

- **Côté GCP** : lors de la création, cocher **HTTP** + **HTTPS** (ports 80/443).
  Optionnellement **SSH** (22) — ou garder SSH fermé et utiliser le terminal web GCP.
- **Côté VM** : `ufw` autorise 22/80/443 (installé par l'installateur).
- **HTTPS obligatoire** : nginx + Let's Encrypt + HSTS.
- **Identifiants** : `JWT_SECRET` généré aléatoirement, stocké dans `.env.production`
  (permissions restreintes). Base SQLite chiffrée par accès.

## Sauvegardes

- **Cron `backup.sh`** : sauvegarde de la base + uploads, rotation 14 jours.
- **Restauration** : voir `docs/04-SAUVEGARDE-RESTAURATION.md`.
- Optionnel (hors-serveur) : synchroniser les archives vers Google Drive (vous avez
  le connecteur Drive) ou Cloud Storage (5 Go gratuits).

## Anti-sleep & disponibilité

- **VM e2-micro Always Free** : ne se met **pas en veille** (24h/24).
- **PM2** : redémarrage automatique après crash ou dépassement mémoire.
- **Supervision** : health check toutes les 5 min + récupération automatique.

## Migration future

Architecture **invariante** (VM standard Ubuntu + Node + SQLite + nginx + PM2).
Pour migrer : récupérer `data/` (base + uploads), redéployer sur un serveur,
reconfigurer nginx/PM2/cron. Le schéma SQLite est portable.
