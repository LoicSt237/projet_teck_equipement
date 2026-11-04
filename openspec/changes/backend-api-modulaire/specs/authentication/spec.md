# Spec Delta

## Purpose

Permet à une personne de créer un compte, de se connecter et de maintenir sa session au moyen de jetons, sans révéler l'existence des comptes ni accorder de privilèges à l'inscription.

## ADDED Requirements

### Requirement: Inscription sans élévation de rôle
Le système SHALL permettre une inscription publique avec e-mail, mot de passe, prénom et nom, et SHALL toujours créer le compte avec le rôle `EMPLOYE`, quel que soit le rôle éventuellement fourni dans la requête.

#### Scenario: Inscription réussie
- **WHEN** un visiteur s'inscrit avec un e-mail non utilisé et un mot de passe conforme
- **THEN** un compte `EMPLOYE` actif est créé et le mot de passe n'est jamais renvoyé ni stocké en clair

#### Scenario: Tentative de création d'un administrateur
- **WHEN** la requête d'inscription contient `role: "ADMIN"`
- **THEN** le compte créé a malgré tout le rôle `EMPLOYE`

#### Scenario: E-mail déjà utilisé
- **WHEN** l'e-mail fourni correspond déjà à un compte
- **THEN** l'API refuse l'inscription avec un code de conflit

### Requirement: Connexion
Le système SHALL authentifier un utilisateur par e-mail et mot de passe et lui remettre un jeton d'accès de courte durée et un jeton de rafraîchissement de longue durée.

#### Scenario: Connexion réussie
- **WHEN** un utilisateur actif fournit des identifiants valides
- **THEN** il reçoit un jeton d'accès, un jeton de rafraîchissement et son profil

### Requirement: Réponse de connexion indistincte
Le système SHALL renvoyer exactement la même réponse d'échec (statut, code et message) pour un e-mail inconnu, un mauvais mot de passe et un compte désactivé, afin de ne pas révéler l'existence ni l'état d'un compte.

#### Scenario: Compte désactivé
- **WHEN** un utilisateur désactivé tente de se connecter avec le bon mot de passe
- **THEN** la réponse est identique à celle d'un mauvais mot de passe

### Requirement: Rafraîchissement des jetons
Le système SHALL délivrer un nouveau jeton d'accès sur présentation d'un jeton de rafraîchissement valide, non révoqué et non expiré, et SHALL le refuser si le compte est désactivé.

#### Scenario: Jeton valide
- **WHEN** un client présente un jeton de rafraîchissement valide d'un compte actif
- **THEN** il reçoit un nouveau jeton d'accès

#### Scenario: Jeton révoqué ou expiré
- **WHEN** le jeton présenté est révoqué ou expiré
- **THEN** l'API répond 401

### Requirement: Déconnexion
Le système SHALL révoquer le jeton de rafraîchissement transmis lors d'une déconnexion, qui ne peut plus servir ensuite.

#### Scenario: Déconnexion
- **WHEN** un client se déconnecte avec son jeton de rafraîchissement
- **THEN** ce jeton est révoqué et un rafraîchissement ultérieur échoue

### Requirement: Vérification du mot de passe
Le système SHALL permettre à un utilisateur connecté de vérifier son mot de passe actuel avant une opération sensible.

#### Scenario: Mot de passe erroné
- **WHEN** l'utilisateur transmet un mot de passe incorrect
- **THEN** l'API répond que la vérification a échoué sans révéler d'autre information

### Requirement: Jeton d'accès obligatoire sur les routes protégées
Toute route non explicitement publique SHALL exiger un jeton d'accès valide et SHALL répondre 401 en son absence ou s'il est invalide ou expiré.

#### Scenario: Requête sans jeton
- **WHEN** un client appelle une route protégée sans jeton
- **THEN** l'API répond 401
