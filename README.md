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

## Tests

- **Unitaires** (`npm test`) : services avec repositories simulés, gardes, règles de mapping, configuration.
- **Intégration** (`npm run test:integration`) : transactions, concurrence (une seule affectation active), import tout ou rien, audit.
- **API** (`npm run test:api`) : une collection Postman exécutée par Newman contre l'application réelle. Chaque scénario des specs
  OpenSpec (`openspec/changes/backend-api-modulaire/specs/`) y a au moins une requête avec assertions.

## Stockage des fichiers

Les images (avatars, équipements) passent par une interface `FileStorage` : disque local en développement, stockage objet
compatible S3 en production. Voir [docs/stockage.md](docs/stockage.md).

## Déploiement

Voir [docs/deploiement.md](docs/deploiement.md).
