# Proposal

## Why

Le projet visait un déploiement de l'API sur **Google Cloud Run**, mais celui-ci exige une facturation GCP active et des droits de facturation qui ne sont pas disponibles dans l'environnement actuel. La cible retenue devient : **frontend + PWA sur Vercel** et **API conteneurisée sur Railway**, les deux déployés automatiquement depuis **GitHub** à chaque push. Ce changement remplace le plan Cloud Run et le rend obsolète.

## What Changes

- Déployer le frontend/PWA sur **Vercel** via l'intégration Git GitHub (*Root Directory* `frontend`), avec `VITE_API_MODE=api` et `VITE_API_URL` pointant vers Railway, en conservant `frontend/vercel.json` (routage SPA vers `index.html`, `Cache-Control: no-cache` sur les fichiers PWA, cache immuable sur `/assets/*`, `Permissions-Policy: camera=(self)`).
- Déployer le backend sur **Railway** depuis le dépôt GitHub via le `Dockerfile` racine ; `scripts/start.sh` applique `prisma migrate deploy` avant d'ouvrir le port, et l'écoute utilise la variable `PORT` injectée par Railway.
- Utiliser le **PostgreSQL managé Railway** (plugin) pour fournir `DATABASE_URL`.
- Activer `STORAGE_DRIVER=s3` (bucket compatible S3) car le disque du conteneur Railway est éphémère.
- Piloter le déploiement continu par **GitHub** : push sur `main` → Railway et Vercel redéploient ; la CI GitHub Actions reste le garde-fou qualité.
- Retirer le workflow `.github/workflows/deploy-cloud-run.yml` et la documentation Cloud Run, remplacés par la procédure Railway.
- **BREAKING** : la plateforme backend n'est plus Cloud Run. Le changement `deploiement-vercel-cloud-run` est superseded par celui-ci.

## Capabilities

### New Capabilities
- `cloud-deployment`: hébergement du frontend/PWA sur Vercel et de l'API conteneurisée sur Railway, piloté depuis GitHub ; couvre le routage SPA, les en-têtes PWA/sécurité, les variables d'environnement, la base PostgreSQL managée, le stockage S3 et le déploiement continu.

### Modified Capabilities
<!-- Aucune capacité existante modifiée. -->

## Impact

- `frontend/vercel.json` (existant, conservé) ; configuration des variables d'environnement Vercel.
- `docs/deploiement.md` réécrit pour la cible Railway + Vercel (section Cloud Run retirée).
- `.github/workflows/deploy-cloud-run.yml` supprimé ; commentaire d'en-tête de `.github/workflows/ci.yml` mis à jour.
- Optionnel : fichier `railway.json` (ou réglages du service) pour fixer le `Dockerfile`, le *health check* `/health` et la commande de démarrage.
- Aucun changement de code métier ni de schéma Prisma.
