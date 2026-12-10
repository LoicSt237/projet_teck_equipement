# Spec Delta

## Purpose
Définit comment le frontend dialogue avec l'API : client HTTP unique, session de l'utilisateur, rafraîchissement du jeton, protection des routes par rôle et interrupteur entre données fictives et API réelle.

## ADDED Requirements

### Requirement: Mode de données configurable
Le frontend SHALL choisir sa source de données par la variable `VITE_API_MODE` (`mock` ou `api`) et l'adresse de l'API par `VITE_API_URL`. Sans valeur, le mode SHALL être `mock`. En mode `mock`, le frontend MUST NOT émettre de requête réseau vers l'API.

#### Scenario: Mode par défaut
- **WHEN** l'application démarre sans `VITE_API_MODE`
- **THEN** les écrans utilisent les données fictives et aucune requête n'est envoyée à l'API

#### Scenario: Mode API
- **WHEN** l'application démarre avec `VITE_API_MODE=api` et `VITE_API_URL` renseignée
- **THEN** les écrans lisent leurs données depuis cette adresse

#### Scenario: Mode API sans adresse
- **WHEN** `VITE_API_MODE=api` est défini sans `VITE_API_URL`
- **THEN** l'application signale la configuration manquante au lieu d'appeler une adresse inventée

### Requirement: Client HTTP unique
Toutes les requêtes vers l'API SHALL passer par un client unique qui ajoute le jeton d'accès, lit l'enveloppe `{success, data, meta}` et convertit une réponse d'erreur en erreur typée portant le code stable, le message et le statut HTTP. Une panne réseau SHALL produire une erreur distincte d'une réponse du serveur.

#### Scenario: Erreur métier de l'API
- **WHEN** l'API répond 409 avec le code `EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`
- **THEN** l'écran reçoit une erreur portant ce code, ce statut et le message de l'API

#### Scenario: Serveur injoignable
- **WHEN** l'API ne répond pas
- **THEN** l'écran reçoit une erreur « réseau » et affiche l'état d'erreur avec une action « Réessayer »

### Requirement: Connexion et déconnexion
Le frontend SHALL ouvrir une session avec `POST /auth/login`, conserver les jetons de façon à survivre à un rechargement de page, charger l'utilisateur courant (`GET /users/me`) et fermer la session avec `POST /auth/logout`. Un identifiant ou un mot de passe incorrect SHALL afficher l'erreur de l'API sans révéler lequel est faux.

#### Scenario: Connexion réussie
- **WHEN** l'utilisateur soumet des identifiants valides
- **THEN** il arrive sur le tableau de bord et son nom et son rôle s'affichent dans la coque

#### Scenario: Identifiants incorrects
- **WHEN** l'API répond 401 à la connexion
- **THEN** le formulaire reste affiché avec le message de l'API et aucun jeton n'est conservé

#### Scenario: Déconnexion
- **WHEN** l'utilisateur se déconnecte
- **THEN** les jetons locaux sont supprimés, le jeton de rafraîchissement est révoqué côté serveur et l'écran de connexion s'affiche

### Requirement: Rafraîchissement du jeton d'accès
Quand l'API répond 401 à une requête authentifiée, le client SHALL tenter une fois `POST /auth/refresh`, rejouer la requête avec le nouveau jeton, et mutualiser le rafraîchissement quand plusieurs requêtes échouent en même temps. Si le rafraîchissement échoue, la session SHALL être fermée et l'utilisateur renvoyé à la connexion avec l'adresse demandée mémorisée.

#### Scenario: Jeton expiré
- **WHEN** le jeton d'accès a expiré et que le jeton de rafraîchissement est valide
- **THEN** la requête aboutit sans que l'utilisateur ne s'en aperçoive

#### Scenario: Plusieurs requêtes simultanées
- **WHEN** trois requêtes reçoivent 401 en même temps
- **THEN** un seul appel de rafraîchissement est envoyé et les trois requêtes sont rejouées

#### Scenario: Session expirée
- **WHEN** le rafraîchissement est refusé
- **THEN** l'utilisateur est renvoyé à la connexion et, après connexion, revient à la page demandée

### Requirement: Routes protégées par rôle
En mode `api`, toute route hors connexion et inscription SHALL exiger une session. Une route SHALL aussi exiger le rôle autorisé par l'API pour l'action correspondante ; sans ce rôle, la page « introuvable » (404) s'affiche, identique à celle d'une route inexistante, afin de ne pas révéler l'existence de l'écran. Une réponse 403 de l'API au chargement d'un écran SHALL produire la même page. Un visiteur sans session MUST être redirigé vers la connexion et non vers la page 404. Les actions de l'interface que le rôle ne permet pas (créer, modifier, supprimer) SHALL être masquées ou désactivées avec une explication.

#### Scenario: Visiteur non connecté
- **WHEN** un visiteur ouvre `/equipements` sans session
- **THEN** il est redirigé vers la connexion

#### Scenario: Rôle insuffisant
- **WHEN** un utilisateur sans droit d'écriture sur les équipements ouvre `/equipements/nouveau`
- **THEN** la page « introuvable » s'affiche et aucun formulaire n'est montré

#### Scenario: Action refusée par l'API
- **WHEN** l'API répond 403 à une action (clic sur un bouton, envoi d'un formulaire) depuis un écran déjà affiché
- **THEN** l'erreur s'affiche sur place, dans la boîte de dialogue ou le formulaire d'origine, et l'utilisateur garde son écran

#### Scenario: Action masquée
- **WHEN** un utilisateur en lecture seule consulte la liste d'équipements
- **THEN** les boutons « Modifier » et « Supprimer » de chaque ligne sont absents ou désactivés avec une explication
