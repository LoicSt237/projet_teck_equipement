# Spec Delta

## Purpose

Définir le comportement attendu de l'hébergement séparé de l'application web/PWA sur Vercel et de l'API conteneurisée sur Railway, déployés automatiquement depuis GitHub.

## ADDED Requirements

### Requirement: Vercel SPA Routing
The Vercel frontend deployment SHALL serve `index.html` for all client-side application routes so that direct navigation and page reloads never return HTTP 404.

#### Scenario: Rechargement d'une route applicative
- **WHEN** un utilisateur recharge ou ouvre directement une route telle que `/equipements` ou `/e/123` sur Vercel
- **THEN** Vercel sert `index.html` avec un statut HTTP 200 et laisse le routeur React afficher l'écran correspondant

### Requirement: PWA Cache-Control and Camera Permissions
The Vercel frontend deployment SHALL serve PWA control files without durable browser caching and explicitly allow camera access for the application origin.

#### Scenario: Revalidation du service worker et du manifeste
- **WHEN** le navigateur demande `/sw.js`, `/manifest.webmanifest` ou `/offline.html` sur Vercel
- **THEN** la réponse inclut `Cache-Control: no-cache` afin que les mises à jour de la PWA soient détectées immédiatement

#### Scenario: Cache immuable des ressources empreintes
- **WHEN** le navigateur demande un fichier sous `/assets/` sur Vercel
- **THEN** la réponse inclut `Cache-Control: public, max-age=31536000, immutable`

#### Scenario: Autorisation de la caméra pour le scanner QR
- **WHEN** le frontend est servi depuis Vercel en HTTPS
- **THEN** les réponses incluent l'en-tête `Permissions-Policy: camera=(self)` afin que le scanner QR puisse accéder à la caméra

### Requirement: Railway Backend Container Execution
The backend API container SHALL run on Railway using the platform-injected `PORT` variable, apply pending Prisma migrations on startup, and enforce strict CORS and proxy settings.

#### Scenario: Démarrage du conteneur sur Railway
- **WHEN** Railway démarre le conteneur issu du `Dockerfile` racine avec `NODE_ENV=production` et une variable `PORT` injectée
- **THEN** le conteneur exécute `prisma migrate deploy`, écoute sur `PORT` et répond HTTP 200 sur `GET /health` dès que PostgreSQL est joignable

#### Scenario: Appels cross-origin depuis Vercel
- **WHEN** le frontend hébergé sur Vercel envoie une requête API vers Railway
- **THEN** l'API autorise uniquement l'origine exacte configurée dans `CORS_ORIGIN` et lit l'IP client réelle grâce à `TRUST_PROXY=1`

### Requirement: GitHub-driven Continuous Deployment
The frontend and backend deployments SHALL rebuild and redeploy automatically from the GitHub repository when `main` is updated, gated by a green CI run.

#### Scenario: Déploiement après un push sur main
- **WHEN** un commit est poussé sur `main` et que le workflow `CI` réussit
- **THEN** Vercel reconstruit le frontend et Railway reconstruit l'API sans intervention manuelle

#### Scenario: CI rouge
- **WHEN** le workflow `CI` échoue pour un commit sur `main`
- **THEN** aucune nouvelle version n'est promue en production tant que la CI n'est pas verte

### Requirement: Persistent Object Storage
The backend API deployed on Railway MUST use S3-compatible object storage (`STORAGE_DRIVER=s3`) so uploaded equipment images and user avatars survive redeploys and restarts.

#### Scenario: Téléversement d'image en production
- **WHEN** un utilisateur téléverse une photo d'équipement ou un avatar sur l'API Railway
- **THEN** le fichier est stocké dans le bucket objet configuré et reste accessible après un redéploiement du service
