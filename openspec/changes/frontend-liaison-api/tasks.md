# Tasks

## 1. Environnement local et données de démonstration

- [x] 1.1 Écrire `src/scripts/seed-demo.ts` (idempotent, refus si `NODE_ENV=production`) et le script `db:seed:demo` ; vérifier par test (rejeu sans doublon, refus en production) et en comptant les lignes après deux exécutions
- [x] 1.2 Documenter le lancement local sans Docker (PostgreSQL, migrations, seed, API 3000, frontend 5173, `CORS_ORIGIN`, comptes de démonstration) dans le README racine et `frontend/.env.example` ; vérifier en suivant le document à la lettre jusqu'à une connexion réussie

## 2. Ajouts backend

- [x] 2.1 Ajouter `PATCH /auth/password` (schéma, service, route, limiteur, audit, révocation des autres jetons) ; vérifier par tests unitaires et d'intégration : succès, mot de passe actuel faux (401), mot de passe faible (400), sans jeton (401)
- [x] 2.2 Ajouter `createdFrom` / `createdTo` à `GET /equipments` (schéma, dépôt, total de pagination) ; vérifier : période, borne seule, fin avant début (400), combinaison avec recherche et statut
- [x] 2.3 Mettre à jour la collection Postman / les tests d'API (`test:api`) pour les deux ajouts ; vérifier que `npm run test:api` passe

## 3. Socle frontend

- [x] 3.1 Créer `config` (`VITE_API_MODE`, `VITE_API_URL`, erreur claire si `api` sans adresse) ; vérifier par tests des trois scénarios du mode
- [x] 3.2 Créer le client HTTP (enveloppe, `ApiError`, `NetworkError`, annulation) ; vérifier par tests avec un faux `fetch` : succès, 409 avec code, 400 avec détails, panne réseau
- [x] 3.3 Ajouter le rafraîchissement du jeton (promesse partagée, rejeu unique, échec = déconnexion) ; vérifier : trois requêtes simultanées font un seul rafraîchissement, échec renvoie à la connexion
- [x] 3.4 Créer `SessionProvider` (connexion, déconnexion, rechargement via rafraîchissement puis `/users/me`, utilisateur fictif en mode `mock`) ; vérifier par tests, y compris stockage bloqué
- [x] 3.5 Rendre `useResource` asynchrone et annulable, avec les deux sources (mock / api) et invalidation par clé ; vérifier que les 755 tests existants passent sans modification de leur logique, et qu'une réponse tardive n'écrase pas un résultat récent
- [x] 3.6 Créer `useMutation` et brancher les erreurs 400 / 409 dans `useForm` ; vérifier : bouton inactif pendant l'envoi, une seule requête au double clic, erreur rattachée au bon champ avec focus
- [x] 3.7 Créer le registre `capabilities` et brancher routes protégées par rôle, masquage des actions, page 404 commune pour une route inconnue, un écran masqué et une route interdite (visiteur sans session redirigé vers la connexion, 403 d'action affiché sur place), masquage de Maintenance / Rapports / stocks et des champs sans équivalent en mode `api` ; ajouter le test qui compare les droits d'affichage à `src/shared/auth/permissions.ts` ; vérifier les scénarios de routes et de navigation de la spec, et que la page 404 a un titre de niveau 1, un lien de retour et aucun débordement dans les deux thèmes

## 4. Authentification

- [x] 4.1 Brancher Connexion et Inscription sur `/auth/login` et `/auth/register`, avec redirection vers l'adresse demandée ; vérifier contre l'API locale : identifiants faux, compte créé en rôle employé, rechargement qui garde la session
- [x] 4.2 Brancher la déconnexion et le menu utilisateur (nom, rôle) de la coque ; vérifier que le jeton de rafraîchissement est révoqué côté serveur

## 5. Équipements

- [x] 5.1 Brancher la liste du parc (recherche, statut, catégorie, tri, pagination, période `createdFrom/createdTo`) avec l'adaptateur ; vérifier contre l'API locale et trancher la question du détenteur courant
- [x] 5.2 Brancher la fiche d'un équipement (détail, historique des affectations) ; vérifier avec un équipement affecté et un équipement libre
- [x] 5.3 Brancher création et modification (catégories et fournisseurs réels, erreur de numéro de série en doublon sous le champ) ; vérifier le doublon et la mise à jour visible dans la liste
- [x] 5.4 Brancher la suppression et le retrait du parc (dialogue partagé, `EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`, `EQUIPMENT_HAS_HISTORY`) ; vérifier les trois issues contre l'API locale

- [x] 5.5 Brancher l'export CSV du parc (ajout découvert à l'application : le bouton « Exporter » restait une simulation en mode `api`) : téléchargement du fichier du serveur avec les filtres affichés, période d'ajout comprise, nom du fichier lu malgré CORS ; vérifier que le fichier contient autant de lignes que l'API en compte pour les mêmes filtres

## 6. Affectations

- [x] 6.1 Brancher la liste des affectations et l'affectation unitaire et groupée (tout ou rien) ; vérifier le refus d'un équipement déjà affecté
- [x] 6.2 Brancher transfert (vers un utilisateur) et retour (état BON, ENDOMMAGÉ, PERDU) ; vérifier le changement de statut de l'équipement après chaque opération

## 7. Autres écrans

- [x] 7.1 Brancher le tableau de bord (`/dashboard`, activité récente depuis l'audit) et masquer les indicateurs que l'API ne fournit pas ; vérifier chaque indicateur affiché contre la réponse réelle
- [x] 7.2 Brancher Inventaires (liste, création, détail, ajout d'équipements à la campagne — fonction absente de la maquette, ajoutée car une campagne vide est inutilisable —, saisie des lignes, clôture) ; vérifier le cycle complet (l'API n'interdit pas de clôturer une campagne incomplète : l'écran avertit, il ne bloque pas)
- [x] 7.3 Brancher Départements et postes (création, modification, suppression refusée avec affectations actives) ; vérifier les trois cas
- [x] 7.4 Brancher Utilisateurs (liste, création par l'administrateur, changement de rôle, désactivation / réactivation, `LAST_ADMIN_PROTECTED` ; `USER_HAS_ACTIVE_ASSIGNMENTS` ne concerne que la suppression, absente de l'écran : la désactivation affiche seulement le nombre d'équipements encore détenus) ; vérifier chaque refus
- [x] 7.5 Brancher Audit (recherche, catégorie, date, détail) ; vérifier les filtres et masquer les colonnes sans équivalent (aucune colonne sans équivalent : l'adaptateur couvre tous les champs affichés)
- [x] 7.6 Brancher les paramètres de sécurité (formulaire de changement de mot de passe, session en cours conservée) ; le profil n’a pas d’écran dédié, la matrice « Rôles et droits » reste en lecture et reprend celle du backend ; vérifier : confirmation différente refusée avant l'envoi, succès, mot de passe actuel faux

## 8. Vérifications d'ensemble

- [x] 8.1 Ajouter le jeu Playwright contre l'API réelle (`e2e-api/`) : connexion, liste, création, affectation, retour, déconnexion, page 404 pour un rôle limité sur une route réservée et pour une route inconnue ; vérifier qu'il passe en local sans Docker sur une base de test remise à zéro
- [x] 8.2 Repasser les contrôles existants (débordement, axe, tests unitaires, lint, build) en mode `mock` et refaire débordement et axe en mode `api` sur les écrans branchés ; vérifier qu'aucune régression n'apparaît
- [x] 8.3 Mettre à jour `frontend/ECRANS.md` et `frontend/README.md` (mode `api`, écrans masqués, champs retirés, décisions restantes) ; vérifier qu'un nouvel arrivant peut lancer les deux modes

## 9. Docker

- [x] 9.1 Écrire `frontend/Dockerfile` et `frontend/nginx.conf` (repli vers `index.html`, en-têtes de sécurité) ; vérifier statiquement (syntaxe, chemins, arguments de build)
- [x] 9.2 Écrire `docker-compose.yml` (base, API, frontend) et `.env.docker.example` sans secret ; vérifier avec `docker compose config` si disponible, sinon par analyse du YAML, et par recherche de secrets dans les fichiers

## Workflow follow-up

- Passer les contrôles de la CI en ajoutant PostgreSQL comme service pour les tests contre l'API (changement séparé).
- Revoir le stockage du jeton de rafraîchissement (cookie `HttpOnly`) au moment du déploiement.
- Décider du sort de Maintenance, Rapports et stocks (nouveaux modules backend ou abandon).
