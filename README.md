# Teck Équipement — API

API de gestion d'équipements : parc, catégories, fournisseurs, affectations, inventaires, import/export,
tableau de bord, journal d'audit et fiche publique. Un seul processus, un seul schéma de données, un seul déploiement.

**Pile** : Node.js ≥ 20 · TypeScript · Express 5 · Prisma 6 · PostgreSQL · Zod · Vitest · Newman (Postman).

## Démarrage local

Prérequis : Node.js 20 ou plus, et un PostgreSQL 16 accessible.

```bash
npm install
cp .env.example .env          # puis renseignez DATABASE_URL, SHADOW_DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET
npx prisma migrate dev        # applique les migrations et génère le client Prisma
npm run dev                   # http://localhost:3000, rechargement automatique
```

Vérifiez que l'API répond : `curl http://localhost:3000/health` renvoie `{"success":true,"data":{"status":"ok"}}`.

### La base de données

Trois bases distinctes sont nécessaires en développement :

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | base de l'application |
| `SHADOW_DATABASE_URL` | base temporaire que `prisma migrate dev` crée et vide (jamais la base de l'application) |
| `TEST_DATABASE_URL` | base **vidée** par les tests d'intégration et par Newman (jamais la même que `DATABASE_URL`) |

Avec Docker, `docker compose -f docker-compose.dev.yml up -d` démarre un PostgreSQL local. Sans Docker, créez les trois bases
avec `psql` :

```sql
CREATE USER teck WITH PASSWORD 'teck' CREATEDB;
CREATE DATABASE teck_equipement OWNER teck;
CREATE DATABASE teck_equipement_shadow OWNER teck;
CREATE DATABASE teck_equipement_test OWNER teck;
```

Les tests refusent de s'exécuter si `TEST_DATABASE_URL` est absente ou égale à `DATABASE_URL`.

### Premier administrateur

Aucun identifiant par défaut n'existe. Créez le premier administrateur (commande idempotente, sans effet si le compte existe) :

```bash
ADMIN_EMAIL=admin@exemple.com ADMIN_PASSWORD='UnMotDePasseSolide!' npm run db:bootstrap
```

En production (code compilé) : `npm run db:bootstrap:prod`.

## Lancer l'API et le frontend ensemble en local (sans Docker)

Pour essayer les écrans contre l'API réelle. Prérequis : Node 22, PostgreSQL local avec la base `teck_equipement` (voir ci-dessus).

**1. API** (terminal 1, à la racine du dépôt) :

```bash
npm install
cp .env.example .env              # vérifiez DATABASE_URL, JWT_SECRET et CORS_ORIGIN=http://localhost:5173
npx prisma migrate deploy         # applique les migrations à la base de l'application
npm run db:seed:demo              # données de démonstration (refusé si NODE_ENV=production)
npm run dev                       # http://localhost:3000
```

**2. Frontend** (terminal 2) :

```bash
cd frontend
npm install
# créez frontend/.env avec ces deux lignes (le modèle .env.example est en mode mock par défaut) :
#   VITE_API_MODE=api
#   VITE_API_URL=http://localhost:3000
npm run dev                       # http://localhost:5173
```

**3. Connexion** : ouvrez <http://localhost:5173/connexion>. Comptes de démonstration (mot de passe `Demo!2026pass`,
modifiable avec la variable `DEMO_PASSWORD` avant `db:seed:demo`) :

| E-mail | Rôle |
|---|---|
| `admin@demo.local` | ADMIN |
| `responsable@demo.local` | RESPONSABLE |
| `auditeur@demo.local` | AUDITEUR |
| `employe@demo.local`, `employe2@demo.local`, `employe3@demo.local` | EMPLOYE |

Le seed est **idempotent** (le relancer ne crée aucun doublon) et ses mots de passe sont connus de tous : ne l'exécutez jamais
contre une base réelle. Sans `VITE_API_MODE=api`, le frontend reste en mode `mock` (données fictives, aucun appel réseau).

Dépannage : après dix tentatives de connexion en quinze minutes, l'API répond 429 « Trop de tentatives » (limite de sécurité) ; patientez ou relancez l'API avec `RATE_LIMIT_AUTH=1000` pour des essais répétés. Une erreur « CORS » dans la console du navigateur signifie que `CORS_ORIGIN` ne contient pas l'adresse exacte du
frontend (`http://localhost:5173`, sans barre finale) ; relancez l'API après modification du `.env`.

## Essayer sur un téléphone

La **caméra**, l'**installation** (PWA) et le **service worker** exigent un contexte sécurisé : HTTPS, ou `localhost`. Ouvrir `http://192.168.x.x:5173` depuis le téléphone (même Wi-Fi) affiche bien l'application, mais **sans caméra ni installation** : le scanner explique le problème et propose la saisie du numéro d'inventaire. Trois façons d'avoir un contexte sécurisé, de la plus simple à la plus complète :

### A. Android + câble USB (le plus simple, aucun compte, aucun HTTPS)

Pour le téléphone, `localhost` est le PC : la caméra et l'installation fonctionnent.

1. Sur le téléphone : activer les **options pour les développeurs** (Paramètres → À propos → toucher 7 fois « Numéro de build »), puis **Débogage USB**. Brancher le câble et accepter l'empreinte du PC.
2. Sur le PC : `adb` doit être disponible (installé avec Android Studio, ou séparément avec les [platform-tools Android](https://developer.android.com/tools/releases/platform-tools) ; sous Windows : `%LOCALAPPDATA%\Android\Sdk\platform-tools`). Vérifier `adb devices` : le téléphone doit apparaître « device » (« unauthorized » = accepter l'empreinte sur le téléphone).
3. Lancer l'API et le frontend comme ci-dessus (API sur 3000, frontend sur 5173), puis rediriger les ports :

   ```bash
   adb reverse tcp:5173 tcp:5173     # frontend (mode développement)
   adb reverse tcp:3000 tcp:3000     # API
   ```
4. Sur le téléphone (Chrome) : ouvrir `http://localhost:5173/connexion` et se connecter. Le navigateur voit la même adresse que le PC : `CORS_ORIGIN=http://localhost:5173` suffit.
5. **Pour essayer l'installation** (le service worker n'existe qu'en version de production), compiler et servir la version de production :

   ```bash
   cd frontend
   VITE_API_MODE=api VITE_API_URL=http://localhost:3000 npm run build
   npx vite preview --host 127.0.0.1 --port 4173 --strictPort    # (--host 127.0.0.1 : adb se connecte en IPv4, sinon « localhost n'a envoyé aucune donnée » ; sous PowerShell, « npm run preview -- … » perd le « -- » : utiliser npx)
   adb reverse tcp:4173 tcp:4173
   ```

   (Sous PowerShell, remplacer la première ligne par `$env:VITE_API_MODE="api"; $env:VITE_API_URL="http://localhost:3000"; npm run build`.)

   puis ouvrir `http://localhost:4173` sur le téléphone et mettre `CORS_ORIGIN=http://localhost:4173` dans le `.env` de l'API (relancer l'API). Chrome propose « Installer EquipCore » (bandeau de l'application ou menu ⋮ → Installer l'application).

### B. Téléphone sur le même Wi-Fi, avec un tunnel HTTPS (iPhone compris)

Il faut **deux** adresses HTTPS : une pour le frontend, une pour l'API. Avec [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (gratuit, sans compte pour les tunnels rapides) :

```bash
cloudflared tunnel --url http://localhost:3000     # → https://aaaa.trycloudflare.com  (API)
```

1. Dans le `.env` de l'API : `CORS_ORIGIN=https://bbbb.trycloudflare.com` (adresse du frontend, créée à l'étape 3), puis relancer l'API.
2. Compiler le frontend avec l'adresse de l'API : `VITE_API_MODE=api VITE_API_URL=https://aaaa.trycloudflare.com npm run build` (dans `frontend/`).
3. Servir et exposer le frontend. Vite refuse les noms d'hôte inconnus : les autoriser avec `ALLOWED_HOSTS` :

   ```bash
   ALLOWED_HOSTS=.trycloudflare.com npm run preview -- --port 4173
   cloudflared tunnel --url http://localhost:4173   # → https://bbbb.trycloudflare.com  (frontend)
   ```
4. Ouvrir l'adresse du frontend sur le téléphone. Les adresses changent à chaque lancement du tunnel : il faut alors recompiler et mettre à jour `CORS_ORIGIN`. (`ngrok` fonctionne de la même façon.)

### C. Version déployée (la plus fidèle)

Une fois l'application déployée sur Vercel (frontend) et Railway (API) (voir « Déploiement »), elle est en HTTPS : ouvrir son adresse sur le téléphone, rien d'autre à configurer. C'est le seul moyen de contrôler vraiment les en-têtes de production (`/sw.js` sans cache, caméra autorisée).

### Que faire ensuite sur le téléphone

- **Scanner** : sur le PC, ouvrir l'écran **Étiquettes** (`/etiquettes`) ou la fiche d'un équipement, afficher le QR code (ou l'imprimer), puis sur le téléphone : barre basse → **Scanner**, accepter la permission de la caméra, viser le code à 15–30 cm. Le bip retentit et la feuille de résultat apparaît. Mode inventaire : choisir une campagne en cours, scanner deux équipements du service, puis le même une seconde fois (« Déjà vérifié »).
- **Installer** : Android → bandeau « Installer EquipCore » ; iPhone (Safari) → Partager → Sur l'écran d'accueil. Puis rouvrir depuis l'icône : plein écran, sans barre d'adresse.
- **Sans caméra** (HTTP simple) : la saisie du numéro d'inventaire reste disponible sur l'écran Scanner.
- **Dépannage** : *page blanche ou « Serveur injoignable »* → l'API n'est pas joignable depuis le téléphone (vérifier `adb reverse` ou l'adresse du tunnel, et que l'API tourne) ; *erreur CORS* → `CORS_ORIGIN` ne correspond pas à l'adresse exacte ouverte sur le téléphone ; *pas d'invite d'installation* → version de développement (compiler, voir A.5), ou application déjà installée, ou invitation écartée (elle revient après 30 jours : effacer les données du site pour la revoir) ; *caméra refusée* → autoriser la caméra dans les réglages du site (Chrome : cadenas → Autorisations ; application installée : réglages Android → Applications → EquipCore → Autorisations).

La procédure de contrôle complète d'une installation (zones sûres, mode avion, mise à jour) est dans `frontend/README.md`, section « Application installable ».

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | serveur de développement avec rechargement |
| `npm run build` | compile vers `dist/` |
| `npm start` | lance le code compilé (`dist/server.js`) |
| `npm run lint` | ESLint, y compris la règle de frontières de modules |
| `npm run typecheck` | vérification des types sans émettre de fichiers |
| `npm test` | tests unitaires (Vitest), sans base de données |
| `npm run test:integration` | tests d'intégration sur `TEST_DATABASE_URL` (migrations appliquées automatiquement) |
| `npm run test:api` | démarre l'API compilée sur la base de test et exécute la collection Postman avec Newman (`npm run build` d'abord) |
| `npm run postman:build` | régénère la collection Postman depuis `tests/postman/build-collection.cjs` |
| `npm run db:migrate` | `prisma migrate dev` (création de migrations, développement uniquement) |
| `npm run db:deploy` | `prisma migrate deploy` (applique les migrations existantes, production) |

`npm run test:api audit public-sheet` n'exécute que ces dossiers de la collection ; `setup` (qui crée les comptes de chaque rôle) est ajouté automatiquement

## Architecture

Un monolithe modulaire à trois couches par module (routes/contrôleur → service → repository), sous un seul `src/`.

```
src/
  app.ts                  composition Express : helmet, CORS, limiteurs, modules, gestion d'erreurs
  server.ts               démarrage et arrêt propre
  config/                 variables d'environnement validées (Zod) ; refus de démarrer si incomplètes
  db/                     client Prisma unique
  shared/                 erreurs, validation, pagination, réponses, permissions, stockage de fichiers
  modules/
    auth/  users/  organization/  equipment/  assignments/
    inventories/  dashboard/  audit/  public-sheet/  import-export/
      <module>.routes.ts       présentation : routes, validation, garde de rôle
      <module>.service.ts      règles métier, transactions
      <module>.repository.ts   requêtes Prisma de CE module uniquement
      <module>.schemas.ts      validation Zod
      index.ts                 API publique du module
prisma/                   schema.prisma et migrations versionnées
tests/
  integration/            tests sur une vraie base PostgreSQL
  postman/                collection Postman (générée) et fichiers de test
scripts/                  exécution de la collection avec Newman
docs/                     stockage de fichiers, déploiement
```

### Règles de dépendance

- Un module n'importe d'un autre module que son `index.ts`, jamais son repository ni ses tables. **ESLint fait échouer
  le lint** si un module importe le repository d'un autre.
- Les cycles sont évités par inversion de dépendance (`src/shared/ports.ts`) : `users`, `organization` et `equipment` déclarent
  ce dont ils ont besoin (`ActiveAssignmentChecker`, `SessionRevoker`) ; `assignments` et `auth` l'implémentent ; `app.ts` les branche.
- Chaque route protégée porte une garde `authorize("action")` définie dans une matrice unique
  (`src/shared/auth/permissions.ts`). Un test parcourt toutes les routes et échoue si l'une n'a pas de garde.

## Rôles

`ADMIN`, `RESPONSABLE`, `AUDITEUR`, `EMPLOYE`. Le rôle est déterminé côté serveur ; l'inscription publique crée toujours un `EMPLOYE`.
La matrice complète est dans `src/shared/auth/permissions.ts`.

## Numéro d'inventaire, inventaires par service et équipements fantômes

- **Numéro d'inventaire** : chaque équipement a un `inventoryNumber` (`INV-0042`) attribué par une séquence PostgreSQL : unique, croissant, jamais réutilisé, non modifiable par l'API (une valeur envoyée est ignorée). `GET /equipments/by-inventory-number/:number` accepte `INV-0042`, `inv-42`, `42` ; toute forme invalide ou inconnue répond le même 404. La recherche textuelle de `GET /equipments` trouve aussi par numéro.
- **Campagne par service** : `POST /inventories` accepte `departmentId` ; les équipements actuellement affectés au département, à ses postes ou à ses utilisateurs sont ajoutés dans la même transaction (département inconnu : 404 ; service sans équipement : campagne vide avec un message).
- **Pointage** : `PATCH /inventories/:id/items/:itemId` accepte `foundLocation` (localisation constatée), retenue seulement si elle diffère de celle de l'équipement. Chaque ligne a un `result` (`VERIFIED`, `OTHER_LOCATION`, `NOT_FOUND`, `UNVERIFIED`) ; les totaux détaillent `verified`, `otherLocation`, `notFound`, `unverified`. À la clôture, une ligne jamais pointée compte comme introuvable.
- **Équipements fantômes** : `GET /inventories/ghosts?months=6` (rôles qui lisent les inventaires) liste les équipements introuvables lors de leurs deux dernières campagnes clôturées (`MISSING_TWICE`) ou affectés et non vérifiés depuis `months` mois (`NOT_VERIFIED`). Calcul à chaque lecture, sans table dédiée. `GET /dashboard/kpis` ajoute `inventories.ghostEquipments` pour ces mêmes rôles.
- **Vue d'ensemble du tableau de bord** : `GET /dashboard/kpis` renvoie aussi `overview` : `situation` (groupes disjoints, dans l'ordre retiré, à compléter, en maintenance, en panne, en stock, en service : la somme égale `equipments.total`), `parkValue` (somme des prix d'achat des équipements non retirés, équipements sans prix comptés à part, sans amortissement) et `topDepartments` (cinq services qui détiennent le plus d'équipements : affectés au service, à ses postes ou à ses utilisateurs). Aucun coût de maintenance : il viendra avec la gestion de la maintenance.
- **QR code et scan** : le QR encode `<site>/e/<identifiant>` (page publique du frontend, fiche publique de l'API). La caméra des navigateurs exige HTTPS (sauf `localhost`) : voir `frontend/README.md` pour le contrôle manuel sur téléphone.

## Vider une liste (ADMIN)

`POST /equipments/purge`, `/categories/purge`, `/users/purge`, `/departments/purge` et `/positions/purge` vident une liste entière. Corps : `{ "password": "<mot de passe de l'administrateur connecté>" }` (revérifié par le serveur, 401 `INVALID_PASSWORD` sinon) ; réponse : `{ "deletedCount": n }`. Réservé au rôle ADMIN (permission `list:purge`), une seule transaction, tracé dans l'audit (`*_LIST_PURGED`). Règles : les équipements partent avec leurs affectations et leur historique ; les catégories sont refusées (409 `CATEGORY_LIST_HAS_EQUIPMENTS`) tant qu'il reste des équipements ; les utilisateurs (sauf ADMIN et le compte connecté), les départements et les postes sont refusés (409 `*_LIST_HAS_ACTIVE_ASSIGNMENTS`) tant qu'une affectation active les vise. **Irréversible.**

## Tests

- **Unitaires** (`npm test`) : services avec repositories simulés, gardes, règles de mapping, configuration.
- **Intégration** (`npm run test:integration`) : transactions, concurrence (une seule affectation active), import tout ou rien, audit.
- **API** (`npm run test:api`) : une collection Postman exécutée par Newman contre l'application réelle. Chaque scénario des specs
  OpenSpec (`openspec/changes/backend-api-modulaire/specs/`) y a au moins une requête avec assertions.

- **Navigateur contre l'API réelle** (`cd frontend && npm run test:e2e:api`) : Playwright remet à zéro la base `*_test` (`tests/e2e-reset.ts`, refuse toute autre base), lance l'API sur 3300 (`tests/e2e-api-server.ts`) et le frontend compilé en mode `api`.

## Docker (facultatif)

`docker-compose.yml` (base, API, frontend) avec `.env.docker` (modèle : `.env.docker.example`) : `docker compose --env-file .env.docker up --build`, puis `docker compose --env-file .env.docker exec api npm run db:bootstrap:prod` pour créer le premier administrateur. Le développement courant se fait sans Docker.

## Stockage des fichiers

Les images (avatars, équipements) passent par une interface `FileStorage` : disque local en développement, stockage objet
compatible S3 en production. Voir [docs/stockage.md](docs/stockage.md).

## Déploiement

Voir [docs/deploiement.md](docs/deploiement.md).
