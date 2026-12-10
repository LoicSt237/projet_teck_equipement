# Proposal

## Why

Le frontend (`frontend/`) affiche vingt écrans mais ne lit que des données fictives et simule toutes ses actions (toasts « simulation »). Le backend (`src/`) expose déjà les routes correspondantes, avec jetons d'accès/rafraîchissement, rôles et pagination. Avant de déployer le backend, il faut vérifier en local que chaque écran fonctionne réellement de bout en bout : sans cette liaison, rien ne prouve que l'interface et l'API sont compatibles. Docker étant inutilisable sur la machine de développement, tout se fait d'abord en local avec PostgreSQL, puis les Dockerfile sont préparés.

## What Changes

- **Client HTTP et session** : un client unique vers l'API (adresse configurable), qui ajoute le jeton d'accès, le rafraîchit sur une réponse 401, et traduit les erreurs `{code, message}` du backend. Une session (connexion, déconnexion, utilisateur courant, rôle) et des routes protégées par rôle. La page 404 unique s'affiche pour une route inexistante, un écran masqué et un utilisateur sans les droits (sans révéler que l'écran existe) ; un visiteur sans session est renvoyé à la connexion.
- **Interrupteur `VITE_API_MODE=mock|api`** : le mode `mock` garde le comportement actuel (et donc les tests existants) ; le mode `api` branche l'API réelle. La bascule se fait écran par écran.
- **Lecture asynchrone** : la couche de ressources (`useResource` et ses hooks) appelle l'API en mode `api`, en conservant les quatre états d'écran (chargement, vide, erreur, nominal).
- **Mutations réelles** : les formulaires et dialogues (connexion, inscription, équipements, affectations, inventaires, départements, utilisateurs, paramètres) envoient de vraies requêtes et affichent les erreurs métier de l'API.
- **Écrans sans route backend masqués** (décision utilisateur) : Maintenance, Rapports et stocks de consommables disparaissent de la navigation en mode `api` ; en mode `mock` ils restent visibles.
- **Petits ajouts backend** : route `PATCH /auth/password` de changement de mot de passe ; paramètres `createdFrom` / `createdTo` sur `GET /equipments`. Les champs d'écran sans équivalent (responsable de département, dernière connexion…) sont retirés ou masqués en mode `api`.
- **Environnement local** : documentation et scripts pour lancer PostgreSQL local, appliquer les migrations, créer un jeu de données de démonstration (seed) et démarrer l'API (3000) et le frontend (5173) avec `CORS_ORIGIN=http://localhost:5173`.
- **Dockerfile** : image du frontend (build statique servi par nginx), et `docker-compose` de l'ensemble (base, API, frontend), écrits mais non exécutés sur la machine actuelle.

## Capabilities

### New Capabilities
- `frontend-api-session`: client HTTP, authentification, rafraîchissement du jeton, session, routes protégées par rôle et interrupteur de mode `mock` / `api`.
- `frontend-api-screens`: comportement des écrans branchés sur l'API (lecture, mutations, erreurs métier, écrans sans équivalent masqués, champs sans équivalent retirés).
- `account-password-change`: changement du mot de passe de l'utilisateur connecté (backend et formulaire des paramètres de sécurité).
- `equipment-period-filter`: filtre de période d'ajout `createdFrom` / `createdTo` sur la liste des équipements (backend et filtre de l'écran).
- `local-dev-environment`: lancement local sans Docker (base, migrations, seed de démonstration, API, frontend) et artefacts Docker (Dockerfile frontend, compose complet).

### Modified Capabilities
- `screen-mockups`: l'exigence « Données fictives uniquement » devient « Données fictives par défaut, API réelle en mode `api` » ; « Signalement des écrans sans équivalent backend » passe du simple signalement au masquage en mode `api`.

## Impact

- **Frontend** : `frontend/src/data/providers/*` (client, ressources asynchrones), nouvelle couche `session`, `AppRoutes.tsx` et `nav.ts` (routes protégées, masquage), tous les écrans de `frontend/src/pages/*` (mutations), `vite.config.ts` (variables d'environnement), `.env.example`, tests (faux client HTTP), CI.
- **Backend** : `src/modules/auth/*` (changement de mot de passe), `src/modules/equipment/*` (filtre de période), nouveau script de seed (`src/scripts/`), éventuelle documentation `docs/`.
- **Infra** : `frontend/Dockerfile`, `frontend/nginx.conf`, `docker-compose.yml` ; `render.yaml` non modifié.
- **Hors périmètre** : déploiement (tâches 10.x du backend), nouveaux modules backend (maintenance, rapports, stocks), MFA et liste blanche d'IP, rôles personnalisés.
