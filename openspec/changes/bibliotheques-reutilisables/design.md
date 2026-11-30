# Design

## Context

Deux dépôts publics existent chez Baloste237, hors de ce dépôt :
- `frontend-design-system` : monorepo pnpm + turbo avec `design-tokens`, `cli`, `components-react` (10 composants, CSS Modules), `components-web` et `storybook`, publié sous le scope `@design-system/*`. La CI utilise pnpm 8 alors que `packageManager` déclare pnpm 11. Aucun mécanisme de versionnage ni de publication.
- `backend-service-library` : vide.

Dans ce dépôt (`projet_teck_equipement`), le code candidat à l'extraction existe déjà : `src/shared/` (erreurs, validation, pagination, rate-limit, auth avec permissions et inspecteur de routes, stockage avec vérification de signature) et `src/modules/audit`, ainsi que `frontend/src/design/tokens.ts` et des composants génériques dans `frontend/src/components`. Le frontend de ce projet est en Tailwind 3 ; le design system existant utilise des CSS Modules.

Décisions déjà prises avec l'utilisateur : paquets npm installables (pas de copie), npmjs.com, scope `@loicst237`, dépôts conservés chez Baloste237 (LoicSt237 a l'écriture, pas l'administration). Voir `proposal.md`.

## Goals / Non-Goals

**Goals:**
- Un projet tiers installe un paquet par une commande npm ordinaire et obtient du code versionné.
- Publication reproductible, déclenchée par la CI, sans manipulation manuelle de jeton.
- Extraction **progressive** et réversible, un paquet à la fois.

**Non-Goals:**
- Migrer l'ancien thème sombre ou copier les 6 anciens microservices.
- Redessiner l'interface (changement distinct) ; ce changement fournit seulement le support de publication des tokens et composants.
- Publier avant que le scope npm existe et que les secrets soient en place.

## Decisions

### D1. Outillage : pnpm + Turborepo + Changesets, dans les deux dépôts

Même outillage des deux côtés pour ne retenir qu'un seul fonctionnement. `pnpm` pour les espaces de travail (déjà utilisé côté frontend), Turborepo pour l'ordre et le cache des tâches (déjà en place), **Changesets** pour le versionnage indépendant par paquet et la génération des versions et journaux de modifications. *Alternatives écartées* : `semantic-release` (versionne depuis les messages de commit, moins adapté à des paquets indépendants dans un monorepo), `lerna` (en retrait par rapport à Changesets).

### D2. Publication par GitHub Actions avec le flux Changesets

Un workflow sur la branche principale exécute installation, lint, compilation, tests, puis `changesets/action` : s'il existe des notes de version en attente, il ouvre ou met à jour une « Pull Request de version » ; à la fusion de celle-ci, il publie les paquets modifiés. La publication utilise le secret `NPM_TOKEN` et active la **provenance** npm (attestation de build) lorsque le dépôt est public. Rien n'est publié depuis un poste local.

*Contrainte de droits* : seul un administrateur de dépôt peut créer un secret ; tant que Baloste237 n'a pas ajouté `NPM_TOKEN` (ou promu LoicSt237), la chaîne s'arrête avant la publication, ce qui est le comportement voulu.

### D3. Renommage du scope du design system

`@design-system/*` devient `@loicst237/*` (`tokens`, `react`, `web`, `cli`). Aucun paquet n'ayant jamais été publié, le renommage n'est pas un changement incompatible pour des consommateurs : les paquets repartent de la version `0.1.0`. Les imports internes et le champ `workspace:*` sont mis à jour dans le même commit. Un test de grep en CI échoue si l'ancien scope réapparaît.

### D4. Design system : tokens d'abord, composants ensuite

Les tokens sont la source unique et la seule chose à figer avant les composants. Les composants génériques sont recodés (ou adaptés depuis `frontend/src/components` de ce projet) sur ces tokens. Le format des tokens reste du **JSON** transformé par le CLI en variables CSS et en configuration Tailwind, de sorte que le design system serve les deux stacks : CSS Modules (existant) et Tailwind (nouveau projet). *Alternative écartée* : réécrire le design system en Tailwind seul, qui exclurait les projets sans Tailwind et jetterait le CLI existant.

Contrainte : l'état du redesign. Les tokens définitifs dépendent de la direction visuelle choisie dans Claude Design ; en attendant, on publie des tokens **provisoires** en version `0.x`, ce qui signale l'instabilité (en `0.x`, une montée mineure peut casser).

### D5. Backend : paquets en ESM + CJS, TypeScript natif

Chaque paquet backend est compilé avec `tsup` en ESM et CJS avec ses déclarations de types, déclare `express`, `zod` ou autre bibliothèque hôte comme **dépendance parente** (pair) et n'embarque que ce qui lui est propre. Test isolé par paquet avec Vitest et `supertest` sur une mini-application Express.

### D6. Règle d'extraction : paramétrer, ne pas copier

Un module du nouveau projet ne devient paquet que si son code peut être séparé de tout ce qui est propre au projet :

```
  src/shared/errors.ts            --> @loicst237/errors          (direct)
  src/shared/validate.ts,
  pagination.ts, response.ts      --> @loicst237/validation      (direct)
  src/shared/auth/* + passwords   --> @loicst237/auth            (secret injecté)
  src/shared/auth/permissions.ts,
  middleware.ts, route-inspector  --> @loicst237/rbac            (permissions injectées)
  src/modules/audit               --> @loicst237/audit           (stockage = interface)
  src/shared/storage/*            --> @loicst237/uploads
  src/shared/rate-limit.ts + config HTTP --> @loicst237/http-security
```

Les rôles `ADMIN`, `RESPONSABLE`, `AUDITEUR`, `EMPLOYE` et la matrice d'accès actuelle restent **dans le projet** : le paquet RBAC reçoit sa table en paramètre. Même chose pour le schéma Prisma de l'audit : le paquet définit une interface `AuditStore` et le projet la branche sur Prisma.

### D7. Adoption dans le nouveau projet : paquet publié, puis suppression de la copie

Pour un paquet donné : (1) extraire et publier ; (2) remplacer les imports du projet par le paquet ; (3) supprimer la copie interne ; (4) vérifier que les tests unitaires et la collection Postman du projet restent verts. Les tests unitaires migrent avec le paquet pour ne pas être perdus. Pendant le développement on peut utiliser `pnpm link` ou un workspace local, mais la fusion dans le projet n'utilise que des versions publiées.

### D8. Dépôts publics, contenu vérifié

Les dépôts étant publics, une vérification automatique (`npm pack --dry-run` listé en CI, plus un scan de secrets) s'assure qu'aucun `.env`, jeton ni donnée de projet n'est publié. Aucun nom, texte ou thème propre à une organisation ne figure dans le code ou les exemples.

## Risks / Trade-offs

- [Le scope `@loicst237` n'existe peut-être pas] → première tâche bloquante : créer le compte ou l'organisation npm et le vérifier ; rien n'est publié avant.
- [Droits : LoicSt237 ne peut pas créer de secret] → demander à Baloste237 d'ajouter `NPM_TOKEN` ou de promouvoir LoicSt237 administrateur ; sinon la publication reste manuelle ponctuelle, ce qu'on évite.
- [Tokens provisoires qui changent avec le redesign] → versions `0.x`, aucun paquet visuel en `1.0.0` avant la direction visuelle validée.
- [Dérive entre le code du projet et celui des paquets] → D7 supprime la copie interne dès l'adoption ; une règle de lint interdit de réintroduire les chemins supprimés.
- [Paquets publics : fuite d'informations] → D8.
- [Dépendance de calendrier avec `backend-api-modulaire`] → l'extraction suit l'avancement réel ; un module encore instable n'est pas extrait.
- [Coût de maintenance de deux dépôts supplémentaires] → outillage identique (D1) et dépendances mises à jour automatiquement par Dependabot.
- [Renommage du scope : consommateurs existants] → aucun paquet n'a jamais été publié sous `@design-system`, le risque est limité aux imports internes du dépôt.

## Migration Plan

1. Créer le scope npm, ajouter les secrets, vérifier les droits. 2. Mettre le design system à niveau (renommage, CI, Changesets) et publier un premier `0.1.0` de tokens. 3. Créer le monorepo backend avec un premier paquet pilote (`errors`), le publier, l'adopter dans le nouveau projet. 4. Répéter pour les autres paquets dans l'ordre de D6. Retour arrière : un paquet publié ne se retire pas durablement ; on le déprécie (`npm deprecate`) et on republie une version corrigée, et le projet revient à la version précédente par son fichier de verrouillage.

## Open Questions

- Licence des paquets (MIT par défaut).
- Politique de support des versions de Node et de React (valeur par défaut : Node 20 et plus, React 18 et 19).
