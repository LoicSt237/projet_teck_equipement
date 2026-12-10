# Spec Delta

## Purpose
Permet à un utilisateur connecté de changer son propre mot de passe, depuis l'API et depuis l'écran des paramètres de sécurité.

## ADDED Requirements

### Requirement: Changement de mot de passe de l'utilisateur connecté
L'API SHALL exposer `PATCH /auth/password` réservée aux utilisateurs authentifiés, qui reçoit le mot de passe actuel et le nouveau mot de passe, vérifie le mot de passe actuel, applique la même règle de complexité qu'à l'inscription, enregistre le nouveau mot de passe haché et révoque les autres jetons de rafraîchissement de l'utilisateur. L'opération SHALL être inscrite dans le journal d'audit sans contenir de mot de passe, et MUST être limitée en fréquence comme les autres routes d'authentification sensibles.

#### Scenario: Changement réussi
- **WHEN** l'utilisateur envoie son mot de passe actuel correct et un nouveau mot de passe conforme
- **THEN** l'API répond 200, le nouveau mot de passe permet de se connecter et les autres sessions sont révoquées

#### Scenario: Mot de passe actuel incorrect
- **WHEN** le mot de passe actuel envoyé est faux
- **THEN** l'API répond 401 avec un code stable et le mot de passe n'est pas modifié

#### Scenario: Nouveau mot de passe trop faible
- **WHEN** le nouveau mot de passe ne respecte pas la règle de complexité
- **THEN** l'API répond 400 `VALIDATION_ERROR` avec le détail du champ

#### Scenario: Utilisateur non connecté
- **WHEN** la requête est envoyée sans jeton valide
- **THEN** l'API répond 401

### Requirement: Formulaire de changement de mot de passe
En mode `api`, l'écran des paramètres de sécurité SHALL proposer un formulaire (mot de passe actuel, nouveau, confirmation) branché sur cette route. La confirmation différente du nouveau mot de passe SHALL être refusée avant l'envoi.

#### Scenario: Confirmation différente
- **WHEN** la confirmation ne correspond pas au nouveau mot de passe
- **THEN** une erreur s'affiche sous la confirmation et aucune requête n'est envoyée

#### Scenario: Succès
- **WHEN** le changement réussit
- **THEN** un message de confirmation s'affiche et les champs sont vidés
