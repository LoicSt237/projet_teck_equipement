# Proposal

## Why

Le projet est actuellement configuré pour un déploiement backend sur Render et une exécution locale via Docker Compose, alors que l'architecture cible vise à héberger l'application web et sa PWA sur **Vercel** et l'API backend conteneurisée sur **Google Cloud Run**. Sans configuration dédiée (en particulier pour les réécritures SPA et les en-têtes PWA sur Vercel, ainsi que l'adaptation de la documentation et du workflow de déploiement vers Cloud Run), le déploiement sur ces deux plateformes entraînerait des erreurs 404 au rechargement des pages, un blocage de la caméra pour le scanner QR ou une absence de détection des mises à jour du service worker.

## What Changes

- Ajout de la configuration Vercel (`frontend/vercel.json`) pour assurer le repli SPA vers `index.html`, la désactivation du cache durable sur les fichiers PWA (`/sw.js`, `/manifest.webmanifest`, `/offline.html`), le cache immuable sur `/assets/*` et l'autorisation explicite de la caméra (`Permissions-Policy: camera=(self)`).
- Documentation et formalisation du déploiement de l'API sur Google Cloud Run à partir du `Dockerfile` racine existant (port dynamique, `TRUST_PROXY=1`, base PostgreSQL managée, stockage objet S3/GCS, variables d'environnement et gestion des migrations Prisma).
- Ajout d'un workflow ou guide d'intégration continue / déploiement via GitHub reliant Vercel (frontend + PWA) et Google Cloud Run (backend) après validation de la CI existante.

## Capabilities

### New Capabilities
- `cloud-deployment`: Configuration d'hébergement séparé Frontend/PWA sur Vercel et Backend Docker sur Google Cloud Run, incluant le routage SPA, les en-têtes PWA/sécurité, les variables d'environnement et l'automatisation via GitHub.

### Modified Capabilities
<!-- Aucune capacité existante modifiée. -->

## Impact

- `frontend/vercel.json` (nouveau fichier à créer lors de l'implémentation).
- `docs/deploiement.md` (mise à jour ou ajout d'une section dédiée Vercel + Google Cloud Run).
- `.github/workflows/` (optionnel : workflow de déploiement Cloud Run après CI verte).
- Aucun impact sur le code métier backend ni sur le schéma Prisma.
