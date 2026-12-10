# Design

## Context

Le projet dispose déjà d'un `Dockerfile` racine (API Node.js/Express/Prisma) et d'un `frontend/Dockerfile` + `frontend/nginx.conf` (build Vite servi par nginx), pensés initialement pour Docker Compose et Render (voir `proposal.md` et `docs/deploiement.md`).

Dans l'architecture cible :
- Le frontend et la PWA (`frontend/public/sw.js`, `manifest.webmanifest`, `offline.html`) sont compilés et servis directement par **Vercel** (qui n'utilise pas `frontend/Dockerfile` ni `frontend/nginx.conf`).
- Le backend est exécuté en conteneur sur **Google Cloud Run** à partir du `Dockerfile` racine.
- **GitHub** sert de dépôt central et de déclencheur CI/CD (workflow `.github/workflows/ci.yml` déjà présent).

## Goals / Non-Goals

**Goals:**
- Assurer la parité fonctionnelle entre `frontend/nginx.conf` et la configuration Vercel (`frontend/vercel.json`) pour le routage SPA, le cycle de vie PWA et l'accès caméra.
- Documenter la configuration complète de Google Cloud Run (variables d'environnement, base PostgreSQL managée, stockage S3/GCS, amorçage du premier administrateur).
- Clarifier le flux de déploiement continu via GitHub (ou CLI en secours).

**Non-Goals:**
- Provisionner l'infrastructure Terraform/Pulumi automatiquement.
- Modifier le code métier de l'API ou du frontend.
- Déployer la base PostgreSQL dans un conteneur Cloud Run (une base managée externe est requise).

## Decisions

1. **Héberger la PWA avec le frontend sur Vercel (`frontend/vercel.json`)**
   - *Choix* : Servir l'app React et les fichiers PWA (`sw.js`, `manifest.webmanifest`, `offline.html`) depuis la même origine Vercel.
   - *Rationale* : Un service worker ne peut contrôler que les pages de sa propre origine ; la PWA fait déjà partie de `frontend/public/`.
   - *Alternative écartée* : Déployer `frontend/Dockerfile` sur Cloud Run — inutile et plus coûteux en temps de démarrage à froid alors que Vercel est optimisé pour les sites statiques/SPA.

2. **Reproduire les règles `nginx.conf` dans `frontend/vercel.json`**
   - *Choix* : Configurer `rewrites` vers `/index.html` (sauf fichiers statiques existants) et `headers` par chemin (`/sw.js`, `/manifest.webmanifest`, `/offline.html`, `/assets/(.*)`, `/(.*)`).
   - *Rationale* : Garantit la détection des mises à jour PWA (`no-cache`) et l'autorisation caméra (`Permissions-Policy: camera=(self)`).

3. **Déploiement Backend sur Google Cloud Run via le `Dockerfile` racine**
   - *Choix* : Conserver le `Dockerfile` existant qui lance `scripts/start.sh` (`prisma migrate deploy` puis `node dist/server.js`) et écoute sur `process.env.PORT`.
   - *Rationale* : Aucune modification du `Dockerfile` n'est nécessaire ; il est déjà compatible avec le contrat Cloud Run (port dynamique, utilisateur non-root `node`, endpoint `/health`).

4. **Passage par GitHub recommandé (mais non bloquant)**
   - *Choix* : Recommander GitHub comme source unique déclenchant à la fois l'intégration Vercel et le build/déploiement Cloud Run (via Cloud Build Trigger ou GitHub Actions), tout en documentant les commandes CLI (`vercel`, `gcloud run deploy`) pour des tests manuels.

## Risks / Trade-offs

- **Cold start Cloud Run avec `prisma migrate deploy`** → Si `min-instances=0`, la première requête après inactivité inclut le démarrage du conteneur et la vérification Prisma. Atténuation : accepter quelques secondes de latence au premier appel ou configurer `min-instances=1` si critique.
- **Disque éphémère Cloud Run** → En cas d'oubli de `STORAGE_DRIVER=s3`, les images téléversées sont perdues à chaque redémarrage. Atténuation : documenter `STORAGE_DRIVER=s3` (Cloudflare R2 ou Google Cloud Storage avec clés HMAC) comme obligatoire en production.
- **Désynchronisation `VITE_API_URL` / `CORS_ORIGIN`** → `VITE_API_URL` est figé au build Vite sur Vercel. Atténuation : déployer d'abord l'API Cloud Run pour obtenir son URL HTTPS, puis configurer `VITE_API_URL` sur Vercel, puis mettre à jour `CORS_ORIGIN` sur Cloud Run avec l'URL Vercel.
