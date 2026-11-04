# Spec Delta

## Purpose

Gère les comptes utilisateurs et leurs profils dans un modèle unique : création par un administrateur, profil personnel, rôle, état actif, avatar et suppression, avec protection du dernier administrateur.

## ADDED Requirements

### Requirement: Compte et profil unifiés
Le système SHALL représenter chaque personne par un seul enregistrement portant à la fois ses identifiants de connexion, son rôle, son état actif et son profil (prénom, nom, e-mail, téléphone, pays, département, poste, avatar).

#### Scenario: Modification de rôle effective immédiatement
- **WHEN** un administrateur change le rôle d'un utilisateur
- **THEN** le prochain jeton d'accès de cet utilisateur porte le nouveau rôle

### Requirement: Création par un administrateur
Le système SHALL permettre à un administrateur de créer un utilisateur avec un rôle choisi, un département et un poste facultatifs, et SHALL refuser l'e-mail déjà utilisé.

#### Scenario: Création réussie
- **WHEN** un administrateur crée un utilisateur avec des données valides
- **THEN** l'utilisateur existe, actif, avec le rôle demandé

#### Scenario: Création par un non-administrateur
- **WHEN** un utilisateur non administrateur tente de créer un utilisateur
- **THEN** l'API répond 403

### Requirement: Profil de l'utilisateur connecté
Le système SHALL fournir `GET /users/me` renvoyant la fiche de l'utilisateur authentifié, avec son rôle et son rattachement.

#### Scenario: Lecture de son profil
- **WHEN** un utilisateur connecté appelle `/users/me`
- **THEN** il reçoit sa propre fiche

### Requirement: Modification du profil et de l'avatar
Le système SHALL permettre à un utilisateur de modifier son propre profil et son avatar, et à un administrateur de modifier ceux de n'importe qui. L'avatar SHALL être une image dont le contenu réel (signature binaire) est vérifié, de taille bornée.

#### Scenario: Modification de son profil
- **WHEN** un utilisateur modifie son propre téléphone
- **THEN** la modification est enregistrée

#### Scenario: Modification du profil d'autrui
- **WHEN** un utilisateur non administrateur modifie le profil d'un autre
- **THEN** l'API répond 403

#### Scenario: Faux fichier image
- **WHEN** le fichier téléversé déclare le type image mais n'en a pas la signature
- **THEN** l'API le refuse

### Requirement: Rôle et état actif réservés aux administrateurs
Le système SHALL réserver aux administrateurs le changement de rôle, la désactivation, la réactivation et la suppression d'un utilisateur.

#### Scenario: Changement de rôle par un responsable
- **WHEN** un utilisateur `RESPONSABLE` tente de changer un rôle
- **THEN** l'API répond 403

### Requirement: Désactivation et révocation des sessions
La désactivation d'un utilisateur SHALL l'empêcher de se connecter et de rafraîchir ses jetons, et SHALL révoquer ses jetons de rafraîchissement existants. Sa réactivation SHALL lui rendre l'accès.

#### Scenario: Désactivation
- **WHEN** un administrateur désactive un utilisateur connecté
- **THEN** son jeton de rafraîchissement est révoqué et sa prochaine connexion échoue

### Requirement: Protection du dernier administrateur
Le système SHALL refuser de rétrograder, désactiver ou supprimer le dernier administrateur actif.

#### Scenario: Dernier administrateur
- **WHEN** il ne reste qu'un administrateur actif et qu'on tente de le désactiver
- **THEN** l'API refuse l'opération avec un code de conflit explicite

### Requirement: Suppression d'un utilisateur
Le système SHALL refuser la suppression d'un utilisateur détenant des affectations actives d'équipement.

#### Scenario: Utilisateur avec équipement affecté
- **WHEN** un administrateur supprime un utilisateur auquel un équipement est affecté
- **THEN** l'API refuse et indique que des affectations actives existent

### Requirement: Liste des utilisateurs
Le système SHALL fournir une liste paginée et filtrable (recherche, rôle, état, département) des utilisateurs, réservée aux rôles autorisés par la matrice d'accès.

#### Scenario: Recherche par nom
- **WHEN** un administrateur recherche « dupont »
- **THEN** seuls les utilisateurs dont le nom ou l'e-mail correspond sont renvoyés
