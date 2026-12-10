# Tasks

Les tâches des groupes 2 à 4 s'exécutent dans les dépôts `Baloste237/frontend-design-system` et `Baloste237/backend-service-library` (écriture accordée à LoicSt237) ; le groupe 5 s'exécute dans ce dépôt.

## 1. Prérequis : comptes, droits et secrets

- [ ] 1.1 Créer le compte ou l'organisation npm `loicst237` (action de l'utilisateur) ; vérifier avec `npm access list packages @loicst237` ou la page du scope qu'il existe et accepte des paquets publics
- [ ] 1.2 Générer un jeton d'automatisation npm limité à la publication du scope ; vérifier qu'il permet `npm publish --dry-run --access public` sur un paquet de test
- [ ] 1.3 Faire ajouter le secret `NPM_TOKEN` aux deux dépôts par un administrateur (Baloste237), ou promouvoir LoicSt237 administrateur ; vérifier par `gh secret list -R Baloste237/<dépôt>`
- [x] 1.4 Choisir la licence (MIT par défaut) et la politique de versions Node et React ; vérifier qu'elles figurent dans le README de chaque dépôt

## 2. Design system : mise à niveau et publication (`frontend-design-system`)

- [x] 2.1 Renommer tous les paquets de `@design-system/*` en `@loicst237/*` (noms, dépendances, imports, README) en les repartant de `0.1.0` ; vérifier qu'aucune occurrence de `@design-system` ne subsiste (`grep`) et que `pnpm install` et `pnpm build` réussissent
- [x] 2.2 Réparer la CI : aligner la version de pnpm de l'action sur `packageManager` (pnpm 11) et ajouter lint et tests ; vérifier qu'un push sur une branche de test donne une CI verte
- [x] 2.3 Ajouter Changesets (configuration, note de version d'exemple, scripts `changeset` et `version`) ; vérifier que `pnpm changeset status` indique la montée prévue pour chaque paquet
- [x] 2.4 Ajouter la vérification du contenu publié (`npm pack --dry-run` listé, scan de secrets) et le champ `files`, `license`, `exports` de chaque paquet ; vérifier que le contenu listé ne contient ni source de test ni fichier d'environnement
- [x] 2.5 Ajouter le workflow de publication (Changesets, provenance npm) ; vérifier à blanc avec `--dry-run` qu'aucun jeton n'apparaît dans les journaux
- [x] 2.6 Vérifier la compatibilité de React en dépendance parente et ajouter un test de rendu pour chaque composant existant ; vérifier que les tests passent (les thèmes clair et sombre sont traités en 5.5 : les composants actuels utilisent des couleurs en dur)
- [ ] 2.7 Publier un premier `0.1.0` de `@loicst237/tokens` ; vérifier l'installation dans un projet vierge sans `.npmrc`

## 3. Bibliothèque backend : création du monorepo (`backend-service-library`)

- [x] 3.1 Initialiser le monorepo (pnpm, Turborepo, TypeScript, ESLint, Vitest, `tsup`) avec un paquet modèle ; vérifier que `pnpm build`, `pnpm lint` et `pnpm test` réussissent
- [x] 3.2 Ajouter Changesets, la CI et le workflow de publication identiques à ceux du design system ; vérifier une CI verte sur une branche de test
- [x] 3.3 Ajouter le README racine (installation d'un paquet, conventions, règle « aucune dépendance à un projet ») et une règle de lint interdisant les imports hors du paquet ; vérifier que la règle échoue sur un import interdit

## 4. Extraction des paquets backend, un par un (`backend-service-library`)

- [x] 4.1 Extraire `@loicst237/errors` depuis `src/shared/errors.ts` avec ses tests ; vérifier les tests du paquet (erreur inattendue masquée, format de réponse) et un test d'installation isolée
- [x] 4.2 Extraire `@loicst237/validation` (validation, pagination bornée, réponses) avec ses tests ; vérifier le test du corps invalide renvoyant 400
- [x] 4.3 Extraire `@loicst237/auth` (jetons, mots de passe, middleware) avec secret injecté et refus sans secret ; vérifier le test d'initialisation sans secret
- [x] 4.4 Extraire `@loicst237/rbac` (table injectée, `authorize`, propriétaire ou administrateur, inspecteur de routes) ; vérifier que l'inspecteur signale une route sans garde sur une application de test
- [x] 4.5 Extraire `@loicst237/audit` avec l'interface `AuditStore` et la tolérance à l'échec ; vérifier qu'un stockage en échec ne fait pas échouer l'appelant
- [x] 4.6 Extraire `@loicst237/uploads` (interface de stockage, disque, S3, signature d'image, taille bornée) ; vérifier qu'un faux fichier image est refusé
- [x] 4.7 Extraire `@loicst237/http-security` (en-têtes, CORS, limiteurs, proxy, santé) ; vérifier le CORS d'une origine non listée et la sonde de santé en échec
- [x] 4.8 Écrire le README de chaque paquet avec un exemple minimal Express et un test qui l'exécute ; vérifier que ces tests passent
- [ ] 4.9 Publier chaque paquet et vérifier l'installation dans un projet vierge sans `.npmrc`

## 5. Adoption dans le nouveau projet (`projet_teck_equipement`)

- [ ] 5.1 Remplacer `src/shared/errors.ts` par `@loicst237/errors`, supprimer la copie et ses tests migrés ; vérifier `npm test` et la collection Postman
- [ ] 5.2 Faire de même pour validation, auth, rbac, audit, uploads et http-security, un paquet à la fois ; vérifier après chaque étape que les tests unitaires, d'intégration et Postman restent verts
- [ ] 5.3 Ajouter une règle de lint interdisant de réintroduire les chemins internes supprimés ; vérifier qu'un import de l'ancien chemin échoue
- [ ] 5.4 Après validation de la direction visuelle, adopter `@loicst237/tokens` et les composants génériques dans `frontend/` et retirer leurs copies ; vérifier le build du frontend et ses tests
- [ ] 5.5 Une fois la direction visuelle validée, définir les tokens des thèmes clair et sombre, faire consommer ces tokens (variables CSS) par les composants du design system et ajouter un test de rendu des deux thèmes pour chacun ; vérifier que les tests passent et qu'aucune couleur en dur ne subsiste dans les CSS des composants

## Workflow follow-up

- Le groupe 1 conditionne tout le reste : rien n'est publié tant que le scope npm et les secrets ne sont pas en place.
- Les tâches 5.4 et 5.5 dépendent du changement de redesign visuel (non encore ouvert).
- Archiver ce changement quand les 7 paquets backend et les paquets du design system sont publiés et adoptés.
