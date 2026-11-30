# Proposal

## Why

Les composants d'interface et le socle technique du backend sont aujourd'hui enfermés dans chaque projet : l'ancien projet répète dans ses 6 microservices les mêmes briques (gestion d'erreurs, validation, authentification, contrôle de rôle, envoi de fichiers), avec des variantes qui divergent, et ses composants React ne sont utilisables que là. Deux dépôts GitHub existent pour les accueillir, `frontend-design-system` (déjà structuré en monorepo) et `backend-service-library` (vide), tous deux chez le compte Baloste237. L'objectif est de les rendre **installables comme paquets npm** pour réutiliser ces briques dans les prochains projets, sans copier de code ni laisser les versions dériver.

## What Changes

- **Publication sur npmjs.com** sous le scope `@loicst237`. Les paquets existants `@design-system/*` sont renommés en `@loicst237/*`, car ce scope n'est pas possédé et ne permet pas la publication.
- **`frontend-design-system`** : renommage des paquets, réparation de la CI (elle utilise pnpm 8 alors que le dépôt déclare pnpm 11), ajout du versionnage et de la publication automatique (Changesets, workflow de publication). Le design system devient la **source** du redesign visuel du nouveau projet : on n'y verse pas l'ancien thème sombre, on y recode les composants génériques (pagination, modale de confirmation, saisie de date, graphiques) sur les nouveaux tokens.
- **`backend-service-library`** : création d'un monorepo (pnpm, turbo, TypeScript) avec CI et publication, puis extraction progressive de paquets depuis le nouveau projet :
  - `@loicst237/errors`
  - `@loicst237/validation`
  - `@loicst237/auth`
  - `@loicst237/rbac`
  - `@loicst237/audit`
  - `@loicst237/uploads`
  - `@loicst237/http-security`
- **Origine du code backend** : le nouveau projet (`backend-api-modulaire`), qui contient les versions corrigées des failles de l'ancien. Un paquet n'est extrait qu'après avoir été éprouvé dans ce projet ; les 6 microservices actuels ne sont pas copiés.
- **Consommation** : le nouveau projet remplace progressivement son code interne par les paquets publiés, au fur et à mesure de leur extraction.
- **Droits** : LoicSt237 a le droit d'écriture sur les deux dépôts. La publication automatique nécessite un secret `NPM_TOKEN` dans chacun, que seul un administrateur (Baloste237) peut ajouter.

## Capabilities

### New Capabilities

- `package-publishing`: règles communes aux deux dépôts de bibliothèques — scope `@loicst237` sur npmjs.com, versionnage sémantique, publication automatique après une CI verte, secret de publication, et consommation des paquets par un projet tiers sans authentification.
- `frontend-design-system-packages`: paquets du design system (tokens, composants React, composants web) installables et versionnés, construits sur les tokens partagés.
- `backend-service-packages`: paquets du socle backend, chacun indépendant, documenté, testé isolément et utilisable dans une application Express.

### Modified Capabilities

<!-- Aucune : le nouveau dépôt n'a pas encore de spec archivée. -->

## Impact

- **Dépôts externes** (propriétaire Baloste237) : `frontend-design-system` (renommage, CI, publication) et `backend-service-library` (création du monorepo). Ce changement les décrit ; leur mise en œuvre se fait dans ces dépôts.
- **Nouveau projet** : à terme, dépendances npm `@loicst237/*` au lieu de code interne dans `src/shared/` ; dépend de `backend-api-modulaire` pour l'extraction du backend, et de la direction visuelle pour le frontend.
- **Comptes et secrets** : compte ou organisation npm `@loicst237` à créer par vous (non vérifié à ce jour), secret `NPM_TOKEN` dans chaque dépôt, droits d'administration à accorder ou secrets ajoutés par Baloste237.
- **Hors périmètre** : copie des 6 microservices de l'ancien projet, redesign lui-même (changement distinct), migration de l'ancien thème dans le design system.
- **Risques** : paquets publics sur npm (ne rien y mettre de spécifique à l'organisation) ; renommage de scope à propager dans tous les imports des paquets existants ; dépendance de calendrier avec `backend-api-modulaire`.
