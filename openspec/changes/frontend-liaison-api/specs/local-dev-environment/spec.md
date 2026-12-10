# Spec Delta

## Purpose
Décrit comment lancer et tester l'ensemble en local sans Docker, et fournit les artefacts Docker pour plus tard.

## ADDED Requirements

### Requirement: Lancement local sans Docker
La documentation SHALL décrire, étape par étape, le lancement local : base PostgreSQL locale, migrations, jeu de données de démonstration, API sur le port 3000 et frontend sur le port 5173 avec `CORS_ORIGIN=http://localhost:5173` et `VITE_API_MODE=api`. Un développeur MUST pouvoir ouvrir le frontend et se connecter en suivant uniquement ce document.

#### Scenario: Premier démarrage
- **WHEN** un développeur suit la documentation sur une machine disposant de PostgreSQL et Node
- **THEN** il se connecte avec un compte de démonstration et voit des équipements issus de la base

### Requirement: Jeu de données de démonstration
Un script de seed SHALL créer, de façon idempotente, des comptes de démonstration pour chaque rôle, des catégories, fournisseurs, départements, équipements dans plusieurs statuts, affectations, un inventaire et des entrées d'audit. Le script MUST refuser de s'exécuter quand `NODE_ENV=production`, et les mots de passe de démonstration MUST NOT être utilisables en production.

#### Scenario: Rejeu du seed
- **WHEN** le script est exécuté deux fois
- **THEN** aucun doublon n'est créé

#### Scenario: Production
- **WHEN** le script est lancé avec `NODE_ENV=production`
- **THEN** il s'arrête avec un message d'erreur sans rien écrire

### Requirement: Test de bout en bout contre l'API locale
Un parcours de test automatisé SHALL s'exécuter contre l'API locale réelle : connexion, liste d'équipements, création, affectation, retour, déconnexion. Il MUST pouvoir être lancé sans Docker.

#### Scenario: Parcours nominal
- **WHEN** le parcours est lancé contre l'API et la base de démonstration
- **THEN** chaque étape réussit et les données créées sont nettoyées ou isolées

### Requirement: Artefacts Docker
Le dépôt SHALL contenir un Dockerfile du frontend (compilation, puis service statique avec repli vers `index.html` pour le routeur) et un `docker-compose.yml` qui assemble base, API et frontend avec des variables d'environnement documentées. Les secrets MUST NOT être versionnés. Ces artefacts SHALL être validés statiquement (syntaxe) tant que Docker n'est pas utilisable sur la machine.

#### Scenario: Adresse profonde
- **WHEN** le frontend conteneurisé reçoit une requête sur `/equipements/abc`
- **THEN** il sert `index.html` afin que le routeur affiche la page

#### Scenario: Secrets
- **WHEN** on inspecte le dépôt
- **THEN** aucun secret réel n'apparaît dans les fichiers Docker ni dans le compose
