# Spec Delta

## Purpose

Définit les exigences de mise en ligne de l'API sur Render avec une base PostgreSQL managée par Render : démarrage reproductible, migrations automatiques, secrets obligatoires, exposition maîtrisée et persistance des fichiers.

## ADDED Requirements

### Requirement: Déploiement reproductible depuis le dépôt
L'API SHALL pouvoir être déployée sur Render à partir du seul dépôt, par une image Docker de production et un fichier Blueprint `render.yaml` déclarant le service web et la base PostgreSQL.

#### Scenario: Déploiement depuis le Blueprint
- **WHEN** le Blueprint est appliqué sur un compte Render vierge
- **THEN** le service web et la base sont créés et reliés par `DATABASE_URL`

### Requirement: Migrations automatiques au démarrage
Le démarrage en production SHALL appliquer les migrations de base de données en attente avant d'accepter du trafic, et SHALL échouer en bloquant le démarrage si une migration échoue.

#### Scenario: Base à jour
- **WHEN** l'application démarre sur une base dont les migrations sont déjà appliquées
- **THEN** elle démarre sans modifier la base

#### Scenario: Migration en échec
- **WHEN** une migration échoue au démarrage
- **THEN** l'application ne démarre pas et l'erreur est visible dans les journaux

### Requirement: Secrets et configuration obligatoires
Le déploiement SHALL fournir `JWT_SECRET` (valeur générée), `DATABASE_URL` et `CORS_ORIGIN` ; l'application SHALL refuser de démarrer en production sans eux et SHALL rejeter une origine CORS `*` en production.

#### Scenario: CORS limité au frontend
- **WHEN** une requête arrive d'une origine différente de `CORS_ORIGIN`
- **THEN** le navigateur ne reçoit pas d'autorisation CORS pour cette origine

### Requirement: Santé et arrêt propre
Le service SHALL exposer `/health` pour la sonde de Render, écouter sur le port fourni par l'hébergeur et se terminer proprement sur le signal d'arrêt en fermant la connexion à la base.

#### Scenario: Sonde de santé
- **WHEN** Render appelle `/health`
- **THEN** il reçoit 200 tant que l'application et la base fonctionnent

### Requirement: Adresse client derrière le proxy
L'application SHALL faire confiance au proxy de l'hébergeur pour déterminer l'adresse IP réelle du client, afin que la limitation de débit s'applique par client et non pour tous.

#### Scenario: Deux clients distincts
- **WHEN** deux clients ayant des IP distinctes appellent l'API via le proxy
- **THEN** leurs compteurs de débit sont indépendants

### Requirement: Persistance des fichiers téléversés
Les images téléversées (équipements, avatars) SHALL survivre à un redéploiement et à un redémarrage du service, y compris sur une offre dont le disque est éphémère, grâce à un stockage persistant externe configurable.

#### Scenario: Redéploiement
- **WHEN** le service est redéployé après le téléversement d'une image
- **THEN** l'image reste accessible par la même URL

### Requirement: Premier administrateur
Le déploiement SHALL fournir une commande d'amorçage idempotente créant le premier administrateur à partir de variables d'environnement, sans identifiants par défaut codés en dur.

#### Scenario: Amorçage répété
- **WHEN** la commande d'amorçage est exécutée deux fois
- **THEN** un seul administrateur existe avec cet e-mail

### Requirement: Vérification automatique avant déploiement
Le dépôt SHALL exécuter en intégration continue la compilation, les tests unitaires et la collection Postman contre une base PostgreSQL de test, et le déploiement automatique SHALL dépendre de leur réussite.

#### Scenario: Collection Postman en échec
- **WHEN** une requête de la collection Postman échoue en intégration continue
- **THEN** l'intégration continue échoue et le déploiement n'est pas déclenché
