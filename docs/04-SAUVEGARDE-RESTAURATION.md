# NTL GESTION CAISSE — Procédures de Sauvegarde et Restauration

**NDAW TRANSPORTS LOGISTIQUE** — édité par **SYAPTECH**

## 1. Architecture des données

- **Base** : SQLite `data/ntl-caisse.db` (fichier unique + WAL).
- **Uploads** : `data/uploads/` (logo, justificatifs).
- **Base démo** : `data/ntl-caisse.demo.db` (données fictives, séparées).

## 2. Sauvegarde manuelle (via l'application)

Administrateur → **Sauvegardes** → **Créer une sauvegarde**.

Le serveur génère un snapshot SQLite et retourne le fichier. La liste
historique des sauvegardes est conservée et consultables.

## 3. Sauvegarde automatique (cron)

```bash
# Installer le cron (quotidien 2h)
(sudo crontab -l 2>/dev/null; echo '0 2 * * * /var/www/ntl-caisse/deploy/backup.sh >> /var/log/ntl-backup.log 2>&1') | sudo crontab -
```

Le script `deploy/backup.sh` :
- Crée une archive `ntl-caisse-YYYYMMDD-HHMMSS.tar.gz` (base + uploads).
- **Rotation** : supprime les archives de plus de 14 jours.
- Stockage : `data/backups/`.

## 4. Restauration (via l'application — sécurité)

Administrateur → **Sauvegardes** → **Restaurer** :

1. Le système **conserve une copie de sécurité** du fichier de base actuel
   avant toute restauration (`pre-restore-*.db`).
2. La restauration remplace le contenu actuel de la base.
3. La connexion à la base est **réinitialisée** (reouverture du handle).

> ⚠ **IRRÉVERSIBLE** pour le contenu actuel. Vérifier la sauvegarde choisie
> avant de confirmer.

## 5. Restauration manuelle (fichier)

```bash
# 1. Arrêter le service
sudo systemctl stop ntl-caisse

# 2. Sauvegarder l'état courant (pré-restauration)
cp -r /var/www/ntl-caisse/data /var/www/ntl-caisse/data.pre-restore-$(date +%s)

# 3. Restaurer l'archive
tar -xzf /var/www/ntl-caisse/data/backups/ntl-caisse-XXXX.tar.gz -C /var/www/ntl-caisse/data

# 4. Relancer le service
sudo systemctl start ntl-caisse

# 5. Vérifier la santé
curl -s http://127.0.0.1:3000/api/health
```

## 6. Restauration via l'API (scriptable)

```bash
# Télécharger une sauvegarde
curl -s -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:3000/api/backups/<id>/download -o backup.db

# Restaurer (le serveur gère la sécurité + réinitialisation de connexion)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:3000/api/backups/<id>/restore
```

## 7. Réplication /异地备份 (bonnes pratiques)

Pour une sécurité optimale :
1. **Copier les archives hors du serveur** (ex. sur un volume externe / NFS /
   service de stockage sécurisé).
2. **Tester la restauration** périodiquement sur un serveur de test.
3. **Conserver plusieurs points** de sauvegarde (rotation 14 jours + archive
   mensuelle manuelle).

## 8. Dépannage

| Problème | Solution |
|----------|----------|
| Restauration échoue | Vérifier que le service est arrêté / la base n'est pas verrouillée (WAL). |
| Base corrompue | Restaurer la dernière archive valide ; vérifier `data/backups/`. |
| Erreur « connection not open » | Le serveur doit relancer le handle (gestion automatique après restore). |
| Sauvegarde vide | Vérifier les droits sur `data/` et le cron (`/var/log/ntl-backup.log`). |
