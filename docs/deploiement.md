# Déploiement et exploitation

L'API se déploie sur **Render** (Web Service Docker + PostgreSQL managé) depuis le fichier [render.yaml](../render.yaml).
Le déploiement automatique ne se déclenche que si l'intégration continue GitHub est verte.

```
GitHub ──push──▶ CI (lint, types, build, tests unitaires, intégration, Newman)
                  └─ verte ──▶ Render : build Docker ─▶ scripts/start.sh ─▶ prisma migrate deploy ─▶ API
```

## 1. Prérequis

| Élément | Pourquoi |
|---|---|
| Dépôt GitHub contenant ce code | Render y lit `render.yaml` et le `Dockerfile` ; la CI y tourne |
| Compte Render | Web Service + PostgreSQL |
| Stockage objet compatible S3 (Cloudflare R2, par exemple) | le disque de Render est **éphémère** : sans lui, les images disparaissent à chaque redéploiement. Voir [stockage.md](stockage.md) |
| URL du frontend | valeur de `CORS_ORIGIN` |

## 2. Première mise en ligne

1. **Pousser le code** sur GitHub (branche `main`) et vérifier que le workflow `CI` est vert (onglet *Actions*).
2. **Créer le bucket S3** (par exemple sur Cloudflare R2), le rendre lisible publiquement, et noter : endpoint, nom du bucket,
   clé d'accès, clé secrète, URL publique de lecture.
3. Dans Render : **New ▸ Blueprint**, choisir le dépôt. Render lit `render.yaml` et propose de créer :
   - la base `teck-equipement-db` ;
   - le service web `teck-equipement-api`.
4. **Renseigner les secrets** demandés (variables `sync: false`, voir le tableau ci-dessous), puis valider.
5. Render construit l'image, démarre le conteneur, **applique les migrations** puis ouvre le port. Le déploiement est réussi quand
   `/health` répond `200`.
6. **Créer le premier administrateur** (voir §4).
7. **Autoriser le frontend** : `CORS_ORIGIN` doit valoir l'URL exacte du frontend (ex. `https://mon-app.vercel.app`).
   `*` est refusé en production.

### 2 bis. Mise en ligne manuelle (sans Blueprint)

À utiliser si Render exige une carte bancaire pour créer un Blueprint. On crée alors les deux ressources à la main.

1. **Base** : *New ▸ PostgreSQL*, nom `teck-equipement-db`, région `Frankfurt`, plan *Free*. Une fois créée, copier
   l'**Internal Database URL** (la base et le service doivent être dans la même région).
2. **Service** : *New ▸ Web Service*, choisir le dépôt, branche `main`. Render détecte le `Dockerfile` (runtime *Docker*).
   Région `Frankfurt`, plan *Free*, *Health Check Path* : `/health`.
   *Auto-Deploy* : choisir « After CI checks pass ».
3. **Variables d'environnement** du service :

   | Clé | Valeur |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | l'Internal Database URL de l'étape 1 |
   | `JWT_SECRET` | une longue chaîne aléatoire (≥ 16 caractères), par exemple `openssl rand -hex 32` |
   | `CORS_ORIGIN` | l'URL exacte du frontend (jamais `*`) |
   | `TRUST_PROXY` | `1` |
   | `PUBLIC_BASE_URL` | l'URL publique du service, ex. `https://teck-equipement-api.onrender.com` |
   | `STORAGE_DRIVER` | `s3` avec les variables `S3_*` du §3, **ou** `local` pour une démonstration (images perdues à chaque redémarrage) |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | pour le premier administrateur (§4) |

4. Valider : Render construit l'image, applique les migrations puis le déploiement est réussi quand `/health` répond `200`.
5. Créer le premier administrateur (§4).

## 3. Variables d'environnement

| Variable | Origine | Rôle |
|---|---|---|
| `NODE_ENV` | fixée à `production` | active les contrôles stricts (CORS obligatoire) |
| `DATABASE_URL` | **automatique** (liée à la base Render) | connexion PostgreSQL ; utilisée aussi par les migrations |
| `JWT_SECRET` | **générée** par Render | signature des jetons d'accès ; l'API refuse de démarrer sans |
| `CORS_ORIGIN` | à saisir | origine exacte du frontend (plusieurs origines : séparées par des virgules) |
| `TRUST_PROXY` | `1` | lit l'IP réelle du client derrière le proxy de Render (limitation de débit par client) |
| `STORAGE_DRIVER` | `s3` | stockage persistant des images |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | à saisir | accès au bucket ; `S3_REGION` vaut `auto` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | à saisir | lus par la commande d'amorçage du premier administrateur |
| `PORT` | fournie par Render | port d'écoute |

Optionnelles (valeurs par défaut sûres) : `ACCESS_TOKEN_TTL` (15m), `REFRESH_TOKEN_TTL_DAYS` (30), `BCRYPT_ROUNDS` (10),
`RATE_LIMIT_GLOBAL` (300), `RATE_LIMIT_AUTH` (10), `RATE_LIMIT_PUBLIC` (30), `RATE_LIMIT_WINDOW_MS` (15 min).

Au démarrage, l'application **refuse de démarrer** et nomme la variable fautive si `DATABASE_URL` ou `JWT_SECRET` manque,
si `CORS_ORIGIN` est absent ou vaut `*` en production, ou si `STORAGE_DRIVER=s3` sans les variables `S3_*`.

## 4. Premier administrateur

Aucun compte n'existe au départ et aucun identifiant par défaut n'est codé en dur. Depuis le **Shell** du service sur Render :

```bash
npm run db:bootstrap:prod
```

La commande lit `ADMIN_EMAIL` et `ADMIN_PASSWORD` (et, facultativement, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`).
Elle est **idempotente** : relancée, elle ne modifie rien si le compte existe (ni mot de passe, ni rôle).
Choisissez un mot de passe solide puis, une fois connecté, changez-le ; vous pouvez ensuite supprimer `ADMIN_PASSWORD` des
variables du service.

Les autres comptes se créent par l'API (`POST /users`, réservé aux administrateurs). L'inscription publique crée toujours un
compte `EMPLOYE`.

## 5. Migrations

- Au démarrage, `scripts/start.sh` exécute `prisma migrate deploy` **avant** d'ouvrir le port. Si une migration échoue, le
  conteneur s'arrête et l'erreur apparaît dans les journaux : l'ancienne version reste en service.
- Les migrations sont versionnées dans `prisma/migrations/`. Elles se créent en développement (`npm run db:migrate`),
  jamais en production (`migrate dev` n'y est jamais exécuté).
- Privilégier des migrations **additives** (nouvelles colonnes nullables, nouvelles tables) pour pouvoir revenir en arrière
  sans perdre de données.

## 6. Exploitation

| Besoin | Où |
|---|---|
| Santé | `GET /health` → `200 {"status":"ok"}` ; `503` si la base est injoignable. C'est la sonde de Render. |
| Journaux | onglet *Logs* du service. Les erreurs internes sont journalisées en détail et renvoyées au client en `500 INTERNAL_ERROR` générique. |
| Audit métier | `GET /audit-logs` (rôles `ADMIN`, `RESPONSABLE`, `AUDITEUR`). |
| Redéployer | pousser sur `main` (déclenché si la CI est verte) ou *Manual Deploy* dans Render. |
| Retour arrière | redéployer le commit précédent depuis Render. |
| Tester la production | `npm run test:api` cible une base de **test** locale ; ne le dirigez jamais vers la production (il vide la base). Pour un contrôle de fumée en production, appeler `/health`. |

### Arrêt propre

À la réception de `SIGTERM` (redéploiement), l'API cesse d'accepter des connexions, termine les requêtes en cours puis ferme la
connexion à la base (10 s maximum avant arrêt forcé).

## 7. Limites du plan gratuit

- **Mise en veille du service web** après une période d'inactivité : la première requête suivante est lente (démarrage à froid
  de plusieurs secondes). Un ping planifié sur `/health` peut l'atténuer, ou un plan payant.
- **Base PostgreSQL gratuite** : durée de vie et taille limitées par Render ; **vérifiez les quotas actuels au moment du
  déploiement** et prévoyez un plan payant (ou des sauvegardes) pour des données à conserver.
- **Disque éphémère** : tout fichier écrit dans le conteneur disparaît à chaque redéploiement ou redémarrage, d'où le stockage S3.
- **Pas de sauvegarde automatique des données** dans ce projet : à mettre en place côté hébergeur.

## 8. Dépannage

| Symptôme | Cause probable |
|---|---|
| Le service ne démarre pas, journal « Configuration invalide — X » | variable `X` manquante ou invalide (voir §3) |
| Journal `P1001: Can't reach database server` | `DATABASE_URL` incorrecte ou base pas encore prête ; Render réessaie |
| Le navigateur bloque les appels (CORS) | `CORS_ORIGIN` différent de l'origine exacte du frontend (schéma et port compris) |
| `429` en cascade pour tous les clients | `TRUST_PROXY` absent : tous les clients partagent l'IP du proxy |
| Images perdues après redéploiement | `STORAGE_DRIVER` n'est pas `s3`, ou bucket mal configuré |
| `401` après quelques minutes | le jeton d'accès (15 min) a expiré : utiliser `POST /auth/refresh` |

---

## 9. Déploiement cible : Vercel (Frontend + PWA) + Google Cloud Run (Backend)

L'application peut être déployée en séparant le frontend/PWA sur **Vercel** et l'API Docker sur **Google Cloud Run** :

- **Vercel** sert le build statique Vite (`frontend/dist/`), le routage SPA et les fichiers PWA (`sw.js`, `manifest.webmanifest`, `offline.html`) grâce à [frontend/vercel.json](../frontend/vercel.json).
- **Google Cloud Run** exécute le conteneur issu du [Dockerfile](../Dockerfile) racine (`scripts/start.sh` applique `prisma migrate deploy` avant d'ouvrir le port).

### Ordre de mise en ligne (première fois)

`VITE_API_URL` étant figée dans le bundle Vite au moment du build Vercel :
1. Déployer d'abord l'API sur **Google Cloud Run** pour obtenir son URL HTTPS (ex. `https://teck-equipement-api-xxxx.run.app`).
2. Déployer ensuite le frontend sur **Vercel** avec `VITE_API_URL` pointant vers l'URL Cloud Run.
3. Mettre à jour `CORS_ORIGIN` sur Cloud Run avec l'URL exacte de Vercel (ex. `https://mon-app.vercel.app`, sans barre finale).

### Backend sur Google Cloud Run

- **Base PostgreSQL** : Cloud Run étant sans état, utiliser une base externe managée (Cloud SQL PostgreSQL, Neon, Supabase…) renseignée dans `DATABASE_URL`.
- **Stockage des fichiers** : le disque du conteneur Cloud Run est éphémère ; configurer `STORAGE_DRIVER=s3` avec les variables `S3_*` (Cloudflare R2 ou Google Cloud Storage en mode interopérable S3).
- **Variables d'environnement du service Cloud Run** :
  - `NODE_ENV=production`
  - `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `PUBLIC_BASE_URL`
  - `TRUST_PROXY=1` (indispensable derrière le répartiteur de charge Google pour la limitation de débit par IP)
  - `STORAGE_DRIVER=s3` et `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`
  - `PORT` est injectée automatiquement par Cloud Run (8080 par défaut) ; ne pas la figer manuellement.
- **Premier administrateur** : exécuter `npm run db:bootstrap:prod` (via un Cloud Run Job ponctuel ou en ciblant la base depuis un poste autorisé avec `ADMIN_EMAIL` et `ADMIN_PASSWORD`).

### Frontend et PWA sur Vercel

- **Root Directory** : `frontend`
- **Build Command** : `npm run build` (détecté automatiquement via Vite)
- **Output Directory** : `dist`
- **Variables d'environnement Vercel** :
  - `VITE_API_MODE=api`
  - `VITE_API_URL=https://<url-service-cloud-run>` (sans `/` final)
- **Routage SPA et PWA** : [frontend/vercel.json](../frontend/vercel.json) remplace `frontend/nginx.conf` sur Vercel. Il redirige les routes applicatives vers `/index.html`, force `Cache-Control: no-cache` sur `/sw.js`, `/manifest.webmanifest` et `/offline.html`, active le cache immuable sur `/assets/*` et autorise `Permissions-Policy: camera=(self)` pour le scanner QR.

### Flux GitHub recommandé vs CLI

Le passage par **GitHub** est recommandé pour automatiser les déploiements après validation de la CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) :

- **Backend (GitHub Actions → Cloud Run)** : le workflow [.github/workflows/deploy-cloud-run.yml](../.github/workflows/deploy-cloud-run.yml) se déclenche sur `main` uniquement lorsque `CI` réussit. Configurer dans le dépôt GitHub :
  - **Variables** (`Settings ▸ Secrets and variables ▸ Actions ▸ Variables`) : `GCP_PROJECT_ID`, `GCP_REGION` (ex. `europe-west1`), `ARTIFACT_REGISTRY_REPO` (nom du dépôt Docker Artifact Registry).
  - **Secrets** (`Settings ▸ Secrets and variables ▸ Actions ▸ Secrets`) : `GCP_WORKLOAD_IDENTITY_PROVIDER` et `GCP_SA_EMAIL` (authentification OIDC sans clé JSON statique).
- **Frontend (Vercel)** :
  - *Option 1 (native, la plus simple)* : connecter le dépôt GitHub dans Vercel (*Git Integration*, Root Directory `frontend`). Pour attendre la CI avant de promouvoir en production, activer les *Deployment Checks* sur GitHub/Vercel.
  - *Option 2 (contrôlée par GitHub Actions)* : désactiver l'auto-déploiement Vercel et ajouter un workflow `deploy-vercel.yml` déclenché après `CI` avec `vercel pull && vercel build --prod && vercel deploy --prebuilt --prod`.

**Commandes CLI alternatives (déploiement manuel sans GitHub) :**

```bash
# Backend (depuis la racine du dépôt)
gcloud run deploy teck-equipement-api --source . --region europe-west1 --allow-unauthenticated

# Frontend + PWA (depuis frontend/)
cd frontend
vercel --prod
```
