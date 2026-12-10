# Design

## Context

- Le frontend lit ses données par `useResource(key, load(db), isEmpty)` (`frontend/src/data/providers/`). `load` est **synchrone** et lit un objet en mémoire ; un délai simulé ajoute les états de chargement. Les actions (création, suppression…) affichent seulement un message « (simulation) » dans douze pages.
- Le backend répond `{success, data, meta}` ; une erreur porte `code`, `status`, `message`, `details` (classe `AppError`). Les jetons sont dans le **corps** des réponses (accès 15 min, rafraîchissement 30 jours), pas dans des cookies. CORS est piloté par `CORS_ORIGIN` (liste séparée par des virgules, obligatoire en production, `*` interdit).
- Il n'existe aucun script de seed (seulement `db:bootstrap` pour un premier administrateur) ni de route de changement de mot de passe. `GET /equipments` n'a pas de filtre de période.
- Docker est inutilisable sur la machine ; PostgreSQL local l'est. Le backend a déjà un Dockerfile et `docker-compose.dev.yml` (base seule).

## Goals / Non-Goals

**Goals :**
- Chaque écran couvert par l'API fonctionne de bout en bout en local avec de vraies données et de vraies mutations.
- Garder les 755 tests unitaires et les 200 contrôles Playwright utilisables (mode `mock`).
- Basculer écran par écran, sans réécriture en bloc.

**Non-Goals :**
- Déploiement (tâches 10.x du backend), nouveaux modules backend (maintenance, rapports, stocks), MFA, liste blanche d'IP, rôles personnalisés.
- Exécuter Docker sur cette machine.

## Decisions

### D1. Interrupteur `VITE_API_MODE` plutôt que remplacement direct
Le mode est lu une fois au démarrage (`mock` par défaut). Un module `config` expose `apiMode` et `apiUrl`, et échoue clairement si `api` est choisi sans adresse. **Alternative écartée** : supprimer le mock. Elle obligerait à réécrire tous les tests d'un coup et supprimerait l'aperçu hors ligne des maquettes.

### D2. Une interface de ressource, deux implémentations
`useResource` garde sa signature de sortie (`status`, `data`, `stale`, `error`, `reload`, `preview`). Son entrée devient asynchrone : `load(ctx) => T | Promise<T>`, où `ctx` donne soit la base fictive (mock), soit le client HTTP (api), plus un `AbortSignal`. Chaque hook (`useEquipments`, `useUsers`…) choisit sa fonction de lecture selon le mode. Les requêtes obsolètes sont annulées (`AbortController`) et une réponse tardive est ignorée par comparaison de clé, ce qui existe déjà pour le mock.

```
 page  ->  useEquipments(query)
              |
              +-- mode mock: listEquipments(db, query)      (synchrone, délai simulé)
              +-- mode api : http.get("/equipments", query)  (asynchrone, annulable)
                                   |
                              adaptateur : réponse API -> type du frontend
```

### D3. Adaptateurs de réponse
Les types du frontend ont été écrits « au format de l'API », mais certaines vues y ajoutent des jointures (nom de catégorie, détenteur courant). Un adaptateur par ressource convertit la réponse en type d'écran et ne contient aucune logique d'affichage. Un test de contrat par ressource compare un exemple de réponse réelle (capturé du seed) au type attendu. **Risque** : un écart de forme découvert écran par écran ; c'est pour cela que l'ordre des écrans est incrémental.

### D4. Client HTTP et session
- Un `http.ts` unique : base URL, en-tête `Authorization`, désérialisation de l'enveloppe, `ApiError(code, status, message, details)`, `NetworkError`.
- **Stockage des jetons** : `localStorage` (try/catch, comme le thème) pour le jeton de rafraîchissement, **mémoire** pour le jeton d'accès. Au rechargement, on rafraîchit puis on lit `/users/me`. **Compromis assumé** : un `localStorage` est lisible par un script injecté (XSS) ; des cookies `HttpOnly` demanderaient de changer le backend (CORS avec identifiants, CSRF) et sont reportés au déploiement. Le CSP de l'hébergement statique et l'absence de HTML injecté limitent le risque.
- **Rafraîchissement** : sur 401, une seule promesse partagée appelle `/auth/refresh` ; les requêtes en attente sont rejouées une fois. Échec = déconnexion et redirection vers `/connexion?retour=…`.
- `SessionProvider` expose `user`, `role`, `login`, `logout`, `status` (`loading|anonymous|authenticated`). En mode `mock`, un utilisateur fictif administrateur évite tout changement de comportement.

### D5. Droits : un tableau miroir, l'API reste l'autorité
`data/permissions.ts` existe déjà pour l'écran des rôles. Il devient la source des droits d'affichage (`can("equipment:write")`) et doit refléter `src/shared/auth/permissions.ts`. Un test lit les deux et échoue si une action diverge. Le masquage de l'interface est une aide ; toute action reste refusée par l'API. Un refus de **page** (rôle absent, 403 au chargement) affiche la page 404 commune, comme une route inconnue, pour ne pas révéler l'existence des écrans réservés ; seul un visiteur sans session est redirigé vers la connexion. Un 403 sur une **action** (bouton, formulaire) reste une erreur affichée sur place. Le composant « accès refusé » n'est plus utilisé en mode `api` ; il est conservé en mode `mock` pour ses tests.

### D6. Mutations et erreurs
- Un hook `useMutation(fn)` renvoie `{run, pending, error}`, remplace les `toast("(simulation)")` et rafraîchit les listes via une invalidation par clé de ressource (un petit bus de clés, sans bibliothèque de cache).
- `useForm` reçoit les erreurs de validation (400 `VALIDATION_ERROR`) de l'API : `details` par champ est rattaché au champ et fait remonter le focus ; les codes métier (409) sont passés au composant qui sait les expliquer (boîtes de dialogue déjà prévues : affectation active, dernier administrateur…).
- Bibliothèque de requêtes (TanStack Query) **écartée** : le besoin se limite à lecture, annulation, rechargement et invalidation, déjà couverts par `useResource`.

### D7. Écrans et champs sans équivalent
Un registre `capabilities` (par écran et par champ) indique ce que l'API fournit. La navigation et les routes le lisent : en mode `api`, Maintenance, Rapports et stocks disparaissent et leurs adresses affichent « introuvable ». Les colonnes sans équivalent (dernière connexion, responsable de département, résultat d'audit) sont masquées par le même registre, jamais remplacées par une valeur inventée.

### D8. Ajouts backend
- `PATCH /auth/password` : schéma `{currentPassword, newPassword}`, même règle de complexité que l'inscription, vérification du mot de passe actuel avec le comparateur existant, hachage, révocation des autres jetons de rafraîchissement, entrée d'audit sans mot de passe, limiteur d'authentification. Réponse 401 `INVALID_CURRENT_PASSWORD` si faux.
- `createdFrom` / `createdTo` dans `equipmentListQuery` : dates `AAAA-MM-JJ`, `createdTo` inclusif (jusqu'à la fin du jour, en UTC pour rester déterministe), validation `from <= to`, appliqués dans le dépôt Prisma ; le `total` suit.

### D9. Environnement local et seed
- `src/scripts/seed-demo.ts` (idempotent, refus en production) crée un compte par rôle, des catégories, fournisseurs, départements, postes, ~60 équipements dans tous les statuts, affectations actives et historiques, un inventaire et quelques entrées d'audit. Les identifiants sont documentés et réservés au développement.
- Une variable `VITE_API_URL` pointe sur `http://localhost:3000` ; `CORS_ORIGIN=http://localhost:5173`. Un `frontend/.env.example` et une section du README décrivent les étapes.
- **Tests de bout en bout contre l'API** : un jeu séparé Playwright (`e2e-api/`) lance l'API et le frontend (mode `api`) contre une base de test dédiée remise à zéro avant le jeu ; il n'est pas dans la CI actuelle tant que celle-ci n'a pas de PostgreSQL de service (à ajouter dans une tâche dédiée).

### D10. Docker
- `frontend/Dockerfile` : étape Node (build avec `VITE_API_MODE=api` et `VITE_API_URL` passés en argument de build), étape nginx servant `dist/` avec repli vers `index.html`, en-têtes de sécurité de base.
- `docker-compose.yml` à la racine : `db`, `api` (Dockerfile existant, migrations au démarrage), `web`. Variables lues depuis un `.env` non versionné ; un `.env.docker.example` documente les noms. Validation statique seulement (`docker compose config` quand disponible, sinon analyse du YAML) tant que Docker est inutilisable.

## Risks / Trade-offs

- **Écart de forme API/écran** → adaptateurs + tests de contrat + ordre incrémental des écrans.
- **Jeton de rafraîchissement dans `localStorage`** → accepté pour le local ; à revoir au déploiement (cookies `HttpOnly`).
- **Deux modes à maintenir** → les tests existants tournent en `mock` ; une suite de contrat garantit que chaque hook a les deux implémentations.
- **Pas de CI avec PostgreSQL** → les tests contre l'API réelle restent locaux dans ce changement ; la CI les accueillera plus tard.
- **Écrans masqués en mode `api`** → la documentation (`ECRANS.md`) garde la liste des décisions en attente.
- **Dockerfile non exécutés** → risque d'erreur de syntaxe ou de chemin ; contrôle statique et revue, premier vrai essai au déploiement.

## Open Questions

- Le détenteur courant d'un équipement vient-il de `GET /equipments` ou faut-il un second appel à `/assignments` ? À trancher en regardant la réponse réelle à la tâche « Équipements ».
- Le tableau de bord (`GET /dashboard`) couvre-t-il tous les indicateurs affichés, ou certains sont-ils à masquer ? À confirmer à la tâche correspondante.
