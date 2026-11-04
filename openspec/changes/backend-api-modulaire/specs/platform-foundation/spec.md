# Spec Delta

## Purpose

Définit le comportement transverse de l'API : format uniforme des réponses et des erreurs, validation des entrées, pagination, limitation de débit, configuration obligatoire et endpoint de santé.

## ADDED Requirements

### Requirement: Format de réponse uniforme
L'API SHALL répondre en JSON avec `{ "success": true, "data": ... }` en cas de succès et `{ "success": false, "error": { "code", "message" } }` en cas d'échec, où `code` est un identifiant stable en majuscules.

#### Scenario: Réponse de succès
- **WHEN** une requête valide aboutit
- **THEN** la réponse porte `success: true` et le résultat dans `data`

#### Scenario: Route inconnue
- **WHEN** un client appelle une route qui n'existe pas
- **THEN** l'API répond 404 avec le code `ROUTE_NOT_FOUND`

### Requirement: Validation des entrées
L'API SHALL valider le corps, les paramètres et la query de chaque requête avant tout traitement métier et refuser une requête invalide avec le statut 400 et le code `VALIDATION_ERROR`, en précisant les champs en cause.

#### Scenario: Champ obligatoire manquant
- **WHEN** une requête de création omet un champ obligatoire
- **THEN** l'API répond 400 `VALIDATION_ERROR` sans rien enregistrer

### Requirement: Erreurs internes opaques
L'API SHALL répondre 500 avec un message générique en cas d'erreur inattendue et SHALL NOT exposer le détail technique au client, qui reste consigné dans les journaux serveur.

#### Scenario: Erreur inattendue
- **WHEN** une exception non prévue survient pendant un traitement
- **THEN** le client reçoit 500 `INTERNAL_ERROR` avec un message générique

### Requirement: Pagination et tri des listes
Les endpoints de liste SHALL accepter `page`, `limit` et un tri, borner `limit` à une valeur maximale et renvoyer le total d'éléments avec la page demandée.

#### Scenario: Liste paginée
- **WHEN** un client demande `?page=2&limit=10` sur une liste de 25 éléments
- **THEN** il reçoit les éléments 11 à 20 et un total de 25

#### Scenario: Limite excessive
- **WHEN** un client demande une `limit` supérieure au maximum autorisé
- **THEN** l'API applique le maximum ou refuse la requête avec `VALIDATION_ERROR`

### Requirement: Limitation de débit
L'API SHALL limiter le nombre de requêtes par adresse IP cliente, avec une limite plus stricte sur les routes d'authentification et sur la fiche publique, et SHALL répondre 429 au-delà de la limite. L'adresse IP prise en compte est celle du client réel derrière le proxy de l'hébergeur.

#### Scenario: Trop de tentatives de connexion
- **WHEN** une même IP dépasse la limite des routes d'authentification
- **THEN** l'API répond 429 jusqu'à la fin de la fenêtre

### Requirement: Configuration obligatoire au démarrage
L'application SHALL refuser de démarrer si une variable d'environnement obligatoire (au minimum `DATABASE_URL` et `JWT_SECRET`) est absente, sans valeur de repli codée en dur.

#### Scenario: Secret absent
- **WHEN** l'application démarre sans `JWT_SECRET`
- **THEN** le processus s'arrête avec un message nommant la variable manquante

### Requirement: Endpoint de santé
L'API SHALL exposer `GET /health`, sans authentification, qui répond 200 lorsque l'application tourne et que la base de données est joignable, et 503 sinon.

#### Scenario: Application saine
- **WHEN** un client appelle `/health` et la base répond
- **THEN** l'API répond 200 avec le statut `ok`

#### Scenario: Base injoignable
- **WHEN** la base de données ne répond pas
- **THEN** `/health` répond 503
