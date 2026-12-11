# Tasks

## 1. Nettoyage de la cible Cloud Run et configuration Railway

- [x] 1.1 Supprimer `.github/workflows/deploy-cloud-run.yml` et vérifier qu'il ne reste que `.github/workflows/ci.yml` dans `.github/workflows/`.
- [x] 1.2 Mettre à jour le commentaire d'en-tête de `.github/workflows/ci.yml` (Vercel + Railway au lieu de Cloud Run) et vérifier la validité YAML du fichier (`python -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))"` ou équivalent).
- [x] 1.3 Ajouter `railway.json` à la racine (builder `DOCKERFILE`, `dockerfilePath` `Dockerfile`, `healthcheckPath` `/health`, politique de redémarrage) et vérifier qu'il est un JSON valide (`node -e "JSON.parse(require('fs').readFileSync('railway.json'))"`).

## 2. Déploiement du backend sur Railway

- [x] 2.1 Créer le projet Railway connecté au dépôt GitHub (Root Directory `/`, build Dockerfile), ajouter le plugin PostgreSQL et vérifier que le service se construit sans erreur.
- [ ] 2.2 Renseigner les variables du service (`NODE_ENV=production`, `JWT_SECRET` ≥ 16 caractères, `TRUST_PROXY=1`, `DATABASE_URL` = `${{teck-equipement-db.DATABASE_URL}}`, `STORAGE_DRIVER=s3` + `S3_*`) et vérifier que l'API démarre sans erreur de configuration.
- [x] 2.3 Déployer et vérifier que `scripts/start.sh` applique les migrations puis que `GET https://<service>.up.railway.app/health` répond `200 {"status":"ok"}`.
- [x] 2.4 Amorcer le premier administrateur (`npm run db:bootstrap:prod` avec `ADMIN_EMAIL`/`ADMIN_PASSWORD`) et vérifier un `POST /auth/login` réussi sur l'URL Railway.
- [ ] 2.5 Téléverser une image et vérifier qu'elle reste accessible après un redéploiement du service (stockage S3 persistant).

## 3. Déploiement du frontend et de la PWA sur Vercel

- [x] 3.1 Connecter le dépôt GitHub dans Vercel (Root Directory `frontend`, build `npm run build`, output `dist`) et vérifier que le build de production réussit.
- [x] 3.2 Définir `VITE_API_MODE=api` et `VITE_API_URL=https://<service>.up.railway.app` puis vérifier que l'application déployée charge la page de connexion.
- [x] 3.3 Vérifier sur l'URL Vercel : rechargement direct d'une route (`/equipements`) sans 404, `/sw.js` en `Cache-Control: no-cache`, et en-tête `Permissions-Policy: camera=(self)`.

## 4. Liaison des services, documentation et déploiement continu

- [x] 4.1 Mettre `CORS_ORIGIN` sur Railway à l'URL exacte de Vercel puis vérifier, depuis le frontend Vercel, un appel API authentifié (login + une requête protégée) sans erreur CORS.
- [x] 4.2 Réécrire la section concernée de `docs/deploiement.md` pour Railway + Vercel (retirer Cloud Run/Neon) et vérifier que les commandes et liens documentés correspondent aux services réels.
- [ ] 4.3 Vérifier le flux GitHub : un push sur `main` avec CI verte redéploie Railway et Vercel ; un échec CI n'est pas promu en production (protection de branche / « Wait for CI »).

## Workflow follow-up

- Archiver ce changement une fois les tâches 1–4 terminées et vérifiées.
- Statuer sur l'ancien changement `deploiement-vercel-cloud-run` : le marquer superseded ou le supprimer pour éviter deux plans de déploiement concurrents.
