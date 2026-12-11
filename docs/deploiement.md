# Déploiement et exploitation

L'application est hébergée sur deux services, déployés automatiquement depuis GitHub :

- le **frontend + PWA** sur **Vercel** (build statique Vite, routage SPA, service worker) ;
- l'**API Docker** sur **Railway** (`Dockerfile` racine, PostgreSQL managé, stockage objet S3).

Les deux déploiements ne sont promus qu'après une intégration continue GitHub verte.

```
GitHub ──push──▶ CI (lint, types, build, tests unitaires, intégration, Newman, E2E)
                  ├─ verte ──▶ Vercel : build Vite ──▶ frontend + PWA
                  └─ verte ──▶ Railway : build Docker ──▶ scripts/start.sh ──▶ prisma migrate deploy ──▶ API
```

## 1. Prérequis

| Élément | Pourquoi |
|---|---|
| Dépôt GitHub contenant ce code | Railway et Vercel y lisent le `Dockerfile` et le frontend ; la CI y tourne |
| Compte Railway | Service API + plugin PostgreSQL |
| Compte Vercel | Hébergement du frontend + PWA |
| Stockage objet compatible S3 (Cloudflare R2, par exemple) | le disque du conteneur Railway est **éphémère** : sans lui, les images disparaissent à chaque redéploiement. Voir [stockage.md](stockage.md) |
| URL finale du frontend Vercel | valeur de `CORS_ORIGIN` |

> **Tarification Railway** : il n'existe plus de plan gratuit permanent (crédit d'essai, puis plan payant). Vérifiez les
> tarifs en vigueur et limitez le nombre d'instances. Vercel propose un plan Hobby suffisant pour ce frontend statique.

## 2. Ordre de mise en ligne

`VITE_API_URL` est figée dans le bundle Vite au moment du build : il faut donc **déployer l'API d'abord**.

1. Déployer l'API sur Railway et relever son URL HTTPS (ex. `https://teck-equipement-api.up.railway.app`).
2. Déployer le frontend sur Vercel avec `VITE_API_URL` = URL Railway.
3. Renseigner `CORS_ORIGIN` sur Railway avec l'URL exacte de Vercel (ex. `https://mon-app.vercel.app`, sans barre finale),
   puis redéployer l'API.

## 3. Backend sur Railway

### 3.1 Créer le projet

1. Dans Railway : **New Project → Deploy from GitHub repo**, choisir `LoicSt237/projet_teck_equipement`.
2. Le service est configuré par [railway.json](../railway.json) : builder **DOCKERFILE** (`Dockerfile` racine),
   *healthcheck* `/health`, redémarrage `ON_FAILURE`.
3. **Root Directory** : `/` (racine du dépôt). Ne pas restreindre à `frontend/`.
4. Dans le même projet : **New → Database → PostgreSQL**. Le plugin crée le service `Postgres`.

### 3.2 Variables d'environnement du service API

Renseigner dans l'onglet *Variables* du service API :

| Clé | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `${{teck-equipement-db.DATABASE_URL}}` (référence au plugin PostgreSQL) |
| `JWT_SECRET` | une longue chaîne aléatoire (≥ 16 caractères), par exemple `openssl rand -hex 32` |
| `CORS_ORIGIN` | l'URL exacte de Vercel (jamais `*`) |
| `TRUST_PROXY` | `1` (lit l'IP réelle du client derrière le proxy Railway) |
| `PUBLIC_BASE_URL` | l'URL publique du service, ex. `https://teck-equipement-api.up.railway.app` |
| `STORAGE_DRIVER` | `s3` avec les variables `S3_*` du §4, **ou** `local` pour une démonstration (images perdues à chaque redémarrage) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | pour le premier administrateur (§5) |

`PORT` est **injectée par Railway** : ne pas la figer.

### 3.3 Vérifier le déploiement

Railway construit l'image, `scripts/start.sh` applique `prisma migrate deploy` puis démarre `node dist/server.js`.
Le déploiement est réussi quand `GET https://<service>.up.railway.app/health` répond `200 {"status":"ok"}`.

## 4. Stockage objet S3

Le disque du conteneur Railway est éphémère. Pour conserver les images d'équipements et les avatars, créer un bucket
compatible S3 (par exemple Cloudflare R2), le rendre lisible publiquement, et renseigner :

| Clé | Rôle |
|---|---|
| `S3_ENDPOINT` | endpoint du fournisseur (R2 : `https://<accountid>.r2.cloudflarestorage.com`) |
| `S3_REGION` | `auto` pour R2 |
| `S3_BUCKET` | nom du bucket |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | identifiants d'accès au bucket |
| `S3_PUBLIC_BASE_URL` | URL publique de lecture des fichiers |

L'API **refuse de démarrer** si `STORAGE_DRIVER=s3` sans ces variables. Détails dans [stockage.md](stockage.md).

## 5. Premier administrateur

Aucun compte n'existe au départ et aucun identifiant par défaut n'est codé en dur. Depuis le **shell/console** du
service Railway (ou en local avec `DATABASE_URL` pointant vers la base de production) :

```bash
npm run db:bootstrap:prod
```

La commande lit `ADMIN_EMAIL` et `ADMIN_PASSWORD` (et, facultativement, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`).
Elle est **idempotente** : relancée, elle ne modifie rien si le compte existe (ni mot de passe, ni rôle).
Choisissez un mot de passe solide puis, une fois connecté, changez-le ; vous pouvez ensuite supprimer `ADMIN_PASSWORD`
des variables du service.

Les autres comptes se créent par l'API (`POST /users`, réservé aux administrateurs). L'inscription publique crée
toujours un compte `EMPLOYE`.

## 6. Frontend sur Vercel

1. Dans Vercel : **Add New → Project**, importer `LoicSt237/projet_teck_equipement`.
2. **Root Directory** : `frontend`.
3. **Framework Preset** : Vite (ou « Other »). **Build Command** : `npm run build`. **Output Directory** : `dist`.
4. Variables d'environnement (Production et Preview) :
   - `VITE_API_MODE=api` ;
   - `VITE_API_URL=https://<service>.up.railway.app` (sans `/` final).
5. Déployer. Le fichier [frontend/vercel.json](../frontend/vercel.json) gère le routage SPA et les en-têtes :
   redirection des routes vers `/index.html`, `Cache-Control: no-cache` sur `/sw.js`, `/manifest.webmanifest` et
   `/offline.html`, cache immuable sur `/assets/*`, et `Permissions-Policy: camera=(self)` pour le scanner QR.

Après le premier déploiement, revenir sur Railway et mettre `CORS_ORIGIN` à l'URL Vercel exacte, puis redéployer l'API.

## 7. Variables d'environnement — récapitulatif

| Variable | Où | Origine | Rôle |
|---|---|---|---|
| `NODE_ENV` | Railway | fixée à `production` | active les contrôles stricts (CORS obligatoire) |
| `DATABASE_URL` | Railway | **référence** `${{teck-equipement-db.DATABASE_URL}}` | connexion PostgreSQL ; utilisée aussi par les migrations |
| `JWT_SECRET` | Railway | **à générer** | signature des jetons d'accès ; l'API refuse de démarrer sans |
| `CORS_ORIGIN` | Railway | à saisir | origine exacte du frontend (plusieurs origines : séparées par des virgules) |
| `TRUST_PROXY` | Railway | `1` | lit l'IP réelle du client derrière le proxy Railway |
| `PUBLIC_BASE_URL` | Railway | à saisir | URL publique de l'API |
| `STORAGE_DRIVER` | Railway | `s3` | stockage persistant des images |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | Railway | à saisir | accès au bucket (`S3_REGION` = `auto` pour R2) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Railway | à saisir | lus par la commande d'amorçage du premier administrateur |
| `PORT` | Railway | **fournie par Railway** | port d'écoute |
| `VITE_API_MODE` | Vercel | `api` | le frontend interroge l'API réelle (pas de données fictives) |
| `VITE_API_URL` | Vercel | URL Railway | base des appels API, figée au build |

Optionnelles (valeurs par défaut sûres) : `ACCESS_TOKEN_TTL` (15m), `REFRESH_TOKEN_TTL_DAYS` (30), `BCRYPT_ROUNDS` (10),
`RATE_LIMIT_GLOBAL` (300), `RATE_LIMIT_AUTH` (10), `RATE_LIMIT_PUBLIC` (30), `RATE_LIMIT_WINDOW_MS` (15 min).

Au démarrage, l'application **refuse de démarrer** et nomme la variable fautive si `DATABASE_URL` ou `JWT_SECRET` manque,
si `CORS_ORIGIN` est absent ou vaut `*` en production, ou si `STORAGE_DRIVER=s3` sans les variables `S3_*`.

## 8. Migrations

- Au démarrage, `scripts/start.sh` exécute `prisma migrate deploy` **avant** d'ouvrir le port. Si une migration échoue, le
  conteneur s'arrête et l'erreur apparaît dans les journaux : l'ancienne version reste en service.
- Les migrations sont versionnées dans `prisma/migrations/`. Elles se créent en développement (`npm run db:migrate`),
  jamais en production (`migrate dev` n'y est jamais exécuté).
- Privilégier des migrations **additives** (nouvelles colonnes nullables, nouvelles tables) pour pouvoir revenir en arrière
  sans perdre de données.

## 9. Exploitation

| Besoin | Où |
|---|---|
| Santé | `GET /health` → `200 {"status":"ok"}` ; `503` si la base est injoignable. C'est aussi la sonde Railway (`railway.json`). |
| Journaux | onglet *Deployments / Logs* du service Railway et *Deployments* de Vercel. Les erreurs internes sont journalisées en détail et renvoyées au client en `500 INTERNAL_ERROR` générique. |
| Audit métier | `GET /audit-logs` (rôles `ADMIN`, `RESPONSABLE`, `AUDITEUR`). |
| Redéployer | pousser sur `main` (déclenché si la CI est verte) ou *Redeploy / Deploy Latest Commit* dans Railway ou Vercel. |
| Retour arrière | redéployer le commit précédent depuis Railway (*Deployments → Redeploy*) et Vercel (*Deployments → Promote*). |
| Tester la production | `npm run test:api` cible une base de **test** locale ; ne le dirigez jamais vers la production (il vide la base). Pour un contrôle de fumée en production, appeler `/health`. |

### Arrêt propre

À la réception de `SIGTERM` (redéploiement), l'API cesse d'accepter des connexions, termine les requêtes en cours puis ferme
la connexion à la base (10 s maximum avant arrêt forcé).

## 10. Déploiement continu piloté par GitHub

Railway et Vercel redéploient automatiquement sur la branche `main`. Pour éviter qu'un commit rouge soit promu :

- garder la CI [.github/workflows/ci.yml](../.github/workflows/ci.yml) verte avant fusion ;
- activer la **protection de branche** GitHub sur `main` (statut `CI` requis) ;
- dans Railway, activer **Wait for CI** sur le service si l'option est disponible ;
- dans Vercel, restreindre la production à la branche `main` et utiliser les *Deployment Checks* si nécessaire.

Un push sur `main` avec CI verte redéploie alors Railway et Vercel sans intervention manuelle.

### Commandes CLI alternatives (déploiement manuel)

```bash
# Backend (depuis la racine du dépôt, CLI Railway installé et connecté)
railway up

# Frontend + PWA (depuis frontend/)
cd frontend
vercel --prod
```

## 11. Dépannage

| Symptôme | Cause probable |
|---|---|
| Le service ne démarre pas, journal « Configuration invalide — X » | variable `X` manquante ou invalide (voir §7) |
| Journal `P1001: Can't reach database server` | `DATABASE_URL` incorrecte ou base pas encore prête ; vérifier la référence `${{teck-equipement-db.DATABASE_URL}}` et la connectivité dans le même projet Railway |
| Le navigateur bloque les appels (CORS) | `CORS_ORIGIN` différent de l'origine exacte du frontend (schéma et domaine compris) |
| `429` en cascade pour tous les clients | `TRUST_PROXY` absent : tous les clients partagent l'IP du proxy |
| Images perdues après redéploiement | `STORAGE_DRIVER` n'est pas `s3`, ou bucket mal configuré |
| Page Vercel en 404 sur `/equipements` | `frontend/vercel.json` absent ou mauvaise *Root Directory* Vercel |
| `401` après quelques minutes | le jeton d'accès (15 min) a expiré : utiliser `POST /auth/refresh` |
