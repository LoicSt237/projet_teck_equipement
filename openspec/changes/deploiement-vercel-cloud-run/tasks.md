# Tasks

## 1. Configuration Vercel (Frontend + PWA)

- [x] 1.1 Créer `frontend/vercel.json` avec les règles de réécriture SPA (`/(.*)` vers `/index.html`) et les en-têtes HTTP de sécurité et PWA (`/sw.js`, `/manifest.webmanifest`, `/offline.html` en `Cache-Control: no-cache`, `/assets/(.*)` en `immutable`, et `Permissions-Policy: camera=(self)`), puis vérifier la validité JSON du fichier.
- [x] 1.2 Ajouter ou adapter un test statique côté frontend vérifiant que `frontend/vercel.json` couvre les mêmes en-têtes PWA critiques que `frontend/nginx.conf` et exécuter `cd frontend && npm test`.

## 2. Documentation et Guide de déploiement Cloud Run + Vercel

- [x] 2.1 Mettre à jour `docs/deploiement.md` (ou ajouter une section dédiée) pour documenter le déploiement de l'API sur Google Cloud Run (variables `PORT`, `DATABASE_URL`, `TRUST_PROXY=1`, `CORS_ORIGIN`, `STORAGE_DRIVER=s3`, amorçage `db:bootstrap:prod`) et celui du frontend/PWA sur Vercel (`Root Directory: frontend`, `VITE_API_MODE=api`, `VITE_API_URL`), et vérifier la cohérence des liens et commandes.
- [x] 2.2 Documenter dans `docs/deploiement.md` le flux GitHub recommandé (Vercel Git Integration + Cloud Build / GitHub Actions vers Cloud Run après CI verte) ainsi que les commandes CLI alternatives (`vercel --prod`, `gcloud run deploy --source .`).

## 3. Pipeline GitHub Actions (CI/CD vers Cloud Run et Vercel)

- [x] 3.1 Mettre à jour le commentaire d'en-tête de `.github/workflows/ci.yml` pour refléter le déclenchement des déploiements Cloud Run / Vercel après CI verte, et vérifier que `ci.yml` reste valide.
- [x] 3.2 Ajouter `.github/workflows/deploy-cloud-run.yml` déclenché sur `main` après succès de `CI` : authentification GCP (`google-github-actions/auth`), build et push de l'image Docker racine vers Google Artifact Registry, puis déploiement sur Google Cloud Run (`google-github-actions/deploy-cloudrun`), et valider la syntaxe YAML du workflow.
- [x] 3.3 Documenter dans `docs/deploiement.md` les secrets/variables GitHub requis pour Cloud Run (`GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER` / `GCP_SA_EMAIL` ou `GCP_SA_KEY`, `ARTIFACT_REGISTRY_REPO`) ainsi que le choix pour Vercel (intégration GitHub native ou workflow `deploy-vercel.yml` après CI).

## 4. Mise en ligne et liaison (Neon -> Cloud Run -> Vercel -> CORS)

- [ ] 4.1 Créer le projet PostgreSQL sur **Neon**, récupérer l'URL de connexion pooled/directe (`DATABASE_URL` avec SSL activé) et vérifier la connexion depuis Prisma (les migrations seront appliquées automatiquement par `scripts/start.sh` au démarrage de Cloud Run).
- [ ] 4.2 Déployer l'API backend sur **Google Cloud Run** (`gcloud run deploy teck-equipement-api --source .` ou via GitHub Actions) avec `NODE_ENV=production`, `DATABASE_URL` (Neon), `JWT_SECRET`, `TRUST_PROXY=1`, `STORAGE_DRIVER=s3` (`S3_*`), amorcer le premier administrateur (`npm run db:bootstrap:prod`), et vérifier que `GET <URL_CLOUD_RUN>/health` répond `200`.
- [ ] 4.3 Déployer le frontend et la PWA sur **Vercel** (`Root Directory: frontend`) avec `VITE_API_MODE=api` et `VITE_API_URL=<URL_CLOUD_RUN>`, puis vérifier que l'URL HTTPS Vercel sert l'application, les routes SPA (rechargement sans 404), `/sw.js` (`Cache-Control: no-cache`) et `Permissions-Policy: camera=(self)`.
- [ ] 4.4 Lier les deux services en mettant à jour `CORS_ORIGIN=<URL_VERCEL>` (et `PUBLIC_BASE_URL=<URL_CLOUD_RUN>`) sur Google Cloud Run, puis vérifier la connexion depuis le frontend Vercel, un appel API authentifié et l'installation PWA sur navigateur/téléphone.
