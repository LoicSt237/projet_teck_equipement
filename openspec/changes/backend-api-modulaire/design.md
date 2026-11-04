# Design

## Context

Le nouveau dépôt est vide (hors OpenSpec). L'ancien projet (`projet_gestion_equipement`, lecture seule) fournit le comportement de référence : 6 services Express 5 + Prisma 7 + PostgreSQL, un gateway proxy, RabbitMQ pour l'audit et les KPI. Les piles Express 5, TypeScript, Prisma, PostgreSQL et Zod (validation) sont conservées : elles ne sont pas en cause. Voir `proposal.md` pour la motivation.

Contraintes : déploiement du Web Service sur le plan gratuit de Render (disque éphémère, mise en veille après inactivité) avec une base PostgreSQL managée par Render ; équipe réduite ; vérification des comportements par une collection Postman exécutée par Newman.

## Goals / Non-Goals

**Goals:**
- Un seul processus, un seul schéma de données, un seul déploiement.
- Des frontières de modules explicites, vérifiables automatiquement.
- Une autorisation centralisée et testable.
- Une chaîne CI qui bloque le déploiement si Postman échoue.

**Non-Goals:**
- Migration des données de l'ancienne production (hypothèse : base vide au départ).
- Découpage ultérieur en services : la structure modulaire le permet mais ce n'est pas un objectif.
- Frontend, génération graphique de QR codes, sauvegardes automatiques des données.

## Decisions

### D1. Monolithe modulaire à trois couches par module

```
src/
  app.ts                  composition Express (helmet, cors, limiteurs, routes)
  server.ts               démarrage, arrêt propre
  config/                 env validée (Zod), refus de démarrer si incomplète
  shared/                 erreurs (AppError), middlewares, pagination, réponses, logger
  db/                     client Prisma unique
  modules/
    auth/  users/  organization/  equipment/  assignments/
    inventories/  dashboard/  audit/  public-sheet/
      <module>.routes.ts       présentation : routes, validation, garde de rôle
      <module>.controller.ts   présentation : HTTP <-> service
      <module>.service.ts      application : règles métier, transactions
      <module>.repository.ts   données : requêtes Prisma de CE module
      <module>.schemas.ts      validation Zod
      index.ts                 API publique du module (ses services)
prisma/schema.prisma      un seul schéma, migrations versionnées
tests/postman/            collection + environnements
```

Règles de dépendance : routes → controller → service → repository. Un module n'importe d'un autre module que son `index.ts` (ses services), jamais son repository ni ses tables. Une règle de lint (`eslint-plugin-boundaries` ou `import/no-restricted-paths`) vérifie cette règle en CI.

*Alternative écartée* : couches strictes globales (tous les contrôleurs ensemble, puis tous les services…). Moins lisible quand les domaines grossissent et contraire au découpage par domaine souhaité.

### D2. Un seul modèle `User`, fusion de `Credential` et `User`

Le compte et le profil vivent dans une seule table (e-mail unique, `passwordHash`, `role`, `isActive`, profil, rattachements). Les jetons de rafraîchissement référencent `userId`. Ceci supprime la désynchronisation constatée dans l'ancien projet (`link-profiles-to-accounts`) et les routes `/internal/*`. La désactivation révoque les jetons dans la même transaction.

### D3. Graphe de dépendances entre modules, sans cycle

```
        audit <------------------ (tous les modules écrivent l'audit)
          ^
  auth --> users --> organization
                        ^
  equipment <-- assignments --> users, organization
     ^               |
  public-sheet ------+      inventories --> equipment
  dashboard (lecture agrégée SQL : equipment + assignments)
```

- `assignments` dépend de `equipment`, `users` et `organization` (valider le bénéficiaire, changer le statut de l'équipement).
- `users`, `organization` et `equipment` ont besoin de savoir s'il existe des affectations actives avant une suppression : ils dépendent d'une **interface** `ActiveAssignmentChecker` déclarée dans leur module et implémentée par `assignments` (inversion de dépendance), branchée à la composition dans `app.ts`. Cela évite le cycle `users <-> assignments`.
- `audit` n'appelle personne : il expose `auditService.record(...)` utilisé par les autres.

*Alternative écartée* : bus d'événements interne pour tout. Il masque les dépendances et rend les tests moins déterministes ; on le garde pour plus tard si un besoin réel apparaît.

### D4. Autorisation centralisée

Une table unique `permissions` (module `shared/auth`) associe chaque action nommée (`equipment:write`, `inventory:validate`, `audit:read`…) à la liste des rôles autorisés, conformément à la matrice de la spec `access-control`. Un middleware `authorize("equipment:write")` est posé sur chaque route ; un test unitaire parcourt toutes les routes enregistrées et échoue si une route non publique n'a pas de garde. La règle « propriétaire ou administrateur » est un second middleware paramétré par un résolveur de propriétaire.

### D5. Mots de passe et jetons

Hachage `bcrypt` (coût 10 à 12), jeton d'accès JWT de 15 minutes, jeton de rafraîchissement opaque stocké (hachage) avec révocation. Un hachage factice est comparé lorsque l'e-mail est inconnu pour égaliser les temps de réponse. `JWT_SECRET` n'a aucune valeur de repli.

### D6. KPI par agrégation SQL

Le tableau de bord exécute des `GROUP BY` sur `Equipment` et `Assignment` à chaque lecture (`COUNT` par statut, par catégorie, disponibles par catégorie, affectations actives par type). Aux volumes visés (milliers de lignes) c'est instantané avec les index sur `status`, `categoryId` et `Assignment(status)`. Suppression de `KpiCounter`, `ProcessedEvent`, du consommateur et de la route de reconstruction.

*Alternative écartée* : conserver des compteurs matérialisés. Ils n'ont de sens qu'avec un bus d'événements et reproduisent le risque de dérive.

### D7. Une seule affectation active, garantie en base

Index unique partiel `Assignment(equipmentId) WHERE status = 'ACTIVE'`, créé dans une migration SQL (Prisma ne l'exprime pas). L'affectation groupée s'exécute dans **une transaction** Prisma qui valide, crée toutes les affectations et passe les équipements à `ASSIGNED`, ou annule tout ; l'ancien « compensation manuelle » entre services n'a plus lieu d'être.

### D8. Audit synchrone et tolérant à l'échec

`auditService.record()` écrit en base dans le même processus, hors de la transaction métier, avec capture d'erreur (journalisée) pour ne jamais faire échouer l'opération. Plus de RabbitMQ. Plus de journaux d'exemple auto-insérés.

### D9. Stockage de fichiers derrière une interface

Interface `FileStorage` (`save`, `url`, `delete`) avec deux implémentations : disque local (développement, tests) et stockage objet compatible S3 (production). Le fournisseur précis (Cloudflare R2 par exemple) est un choix de configuration, pas de code. Le contenu des images est vérifié par signature binaire avant stockage.

### D10. Validation et erreurs

Zod pour toutes les entrées. Une hiérarchie `AppError(code, status, message, details?)` ; un gestionnaire d'erreurs unique produit le format de la spec `platform-foundation` et masque les erreurs inattendues. Pas de purges : aucune route `/purge`.

### D11. Tests

- **Unitaires** (Vitest) : services avec repositories simulés, garde de couverture des routes (D4), règles de dépendance (D1).
- **API / Postman** : une collection par module, exécutée par Newman contre l'application réelle et une base PostgreSQL de test réinitialisée, **distincte de la base de production** (PostgreSQL de service en CI ; base locale en développement), avec des variables d'environnement (URL, jetons par rôle obtenus par un dossier « setup » de connexions). Chaque scénario des specs a au moins une requête Postman avec assertions sur le statut, le code d'erreur et le corps.
- **CI** (GitHub Actions) : installation, lint, compilation, unitaires, démarrage sur PostgreSQL de service, migrations, amorçage, Newman. Le déploiement Render est déclenché seulement si la CI est verte (`autoDeploy` avec `checksPass`).

### D12. Déploiement Render

Image multi-étapes (compilation, puis image d'exécution légère), `prisma migrate deploy` exécuté au démarrage avant l'écoute du port, `render.yaml` déclarant le Web Service Docker et la base PostgreSQL Render, dont la chaîne de connexion alimente `DATABASE_URL` (`fromDatabase`). `prisma migrate deploy` utilise cette seule `DATABASE_URL`. `trust proxy` activé, CORS restreint à l'origine du frontend, `/health` interrogeant la base. Plan gratuit : mise en veille après inactivité ; un ping planifié peut être ajouté plus tard.

### D13. Hypothèses de matrice d'accès

La matrice de la spec `access-control` reprend le comportement observé de l'ancien code et ce que le frontend actuel présuppose, avec ces choix à confirmer pendant la revue : écriture sur les équipements, fournisseurs, affectations et imports pour `ADMIN` et `RESPONSABLE` ; lecture des utilisateurs pour `ADMIN` et `RESPONSABLE` ; création et pointage d'inventaire ouverts à l'`AUDITEUR`, clôture réservée à `ADMIN` et `RESPONSABLE`.

### D14. Base « shadow » pour `prisma migrate dev`

`prisma migrate dev` crée et supprime une base temporaire (« shadow »). Il ne s'exécute qu'en développement, où `shadowDatabaseUrl` pointe vers un PostgreSQL local ou de CI ; la production n'exécute jamais `migrate dev`, uniquement `migrate deploy`.

## Risks / Trade-offs

- [Oubli de fonctionnalités de l'ancien projet] → les specs sont rédigées à partir des routes, schémas et changements de l'ancien dépôt, et la collection Postman sert de liste de contrôle ; une revue des specs avant `apply` est prévue.
- [Cycles de dépendance qui réapparaissent] → règle de lint en CI (D1) et interface inversée (D3).
- [Plans gratuits : mise en veille de Render, durée de vie et taille de la base gratuite Render] → documenter, vérifier les quotas au moment du déploiement, prévoir un plan payant si la démo doit rester éveillée.
- [Exécuter les tests contre la base de production par erreur] → variables de test séparées (`TEST_DATABASE_URL`), jamais la même base que `DATABASE_URL` (D11).
- [Disque éphémère] → stockage objet (D9) ; sans lui les images disparaissent à chaque déploiement.
- [Newman en CI sur base réelle plus lent que des mocks] → base éphémère de service CI, jeu de données minimal, collection structurée par module.
- [Matrice d'accès basée sur des hypothèses] → revue explicite avant implémentation (D13).
- [Réécriture complète sans migration de données] → hypothèse « base vide » consignée dans la proposition ; à rouvrir si une production réelle existe.

## Migration Plan

Nouveau dépôt, aucune migration de données. Déploiement : (1) créer le Blueprint Render, qui crée aussi la base, (2) exécuter l'amorçage du premier administrateur, (3) renseigner `CORS_ORIGIN` avec l'URL Vercel du futur frontend. Retour arrière : redéployer le commit précédent via Render ; les migrations sont additives tant que possible.

## Open Questions

- Fournisseur de stockage objet pour les images (configuration uniquement, n'affecte ni les specs ni les tâches).
- Politique de longueur et de complexité du mot de passe (valeur par défaut : 8 caractères minimum, à ajuster).
