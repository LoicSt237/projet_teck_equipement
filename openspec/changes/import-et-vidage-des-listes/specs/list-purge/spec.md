# Spec Delta

## Purpose
Permet à un administrateur de vider entièrement une liste (équipements, catégories, utilisateurs, départements, postes) après confirmation par son mot de passe, avec des refus qui protègent les données encore utilisées.

## ADDED Requirements

### Requirement: Routes de vidage réservées à l'administrateur
L'API SHALL exposer `POST /equipments/purge`, `/categories/purge`, `/users/purge`, `/departments/purge` et `/positions/purge`, réservées au rôle ADMIN, qui reçoivent `{ password }`, vérifient ce mot de passe contre celui de l'administrateur connecté, exécutent le vidage dans une seule transaction (tout ou rien) et répondent 200 avec `{ deletedCount }`. Chaque vidage SHALL être inscrit dans le journal d'audit avec le nombre d'éléments supprimés, sans mot de passe. Ces routes MUST être limitées en fréquence comme les routes d'authentification sensibles.

#### Scenario: Vidage réussi
- **WHEN** un administrateur envoie son mot de passe correct à une route de vidage
- **THEN** l'API répond 200 avec le nombre d'éléments supprimés et une entrée d'audit est enregistrée

#### Scenario: Mot de passe incorrect
- **WHEN** le mot de passe envoyé est faux
- **THEN** l'API répond 401 avec un code stable et rien n'est supprimé

#### Scenario: Rôle insuffisant
- **WHEN** un utilisateur qui n'est pas ADMIN appelle une route de vidage
- **THEN** l'API répond 403 sans vérifier le mot de passe ni rien supprimer

### Requirement: Règles de chaque vidage
Le vidage des équipements SHALL supprimer aussi leurs affectations, transferts, retours et lignes d'inventaire. Le vidage des catégories SHALL être refusé (409) tant qu'il reste des équipements. Le vidage des utilisateurs SHALL supprimer tous les utilisateurs sauf les ADMIN et le compte connecté, et être refusé (409) tant que l'un d'eux détient une affectation active. Le vidage des départements SHALL être refusé (409) tant qu'une affectation active vise un département ou l'un de ses postes ; sinon il supprime les départements et leurs postes et détache les utilisateurs. Le vidage des postes SHALL suivre la même règle pour les postes seuls.

#### Scenario: Catégories avec équipements
- **WHEN** l'administrateur vide les catégories alors qu'il reste des équipements
- **THEN** l'API répond 409 avec le nombre d'équipements et aucune catégorie n'est supprimée

#### Scenario: Équipements affectés
- **WHEN** l'administrateur vide les équipements alors que certains sont affectés
- **THEN** les affectations et leur historique sont supprimés avec les équipements, et `deletedCount` compte les équipements

#### Scenario: Utilisateurs conservés
- **WHEN** l'administrateur vide les utilisateurs
- **THEN** les comptes ADMIN et le compte connecté subsistent, les autres sont supprimés avec leurs jetons de rafraîchissement

#### Scenario: Utilisateur avec affectation active
- **WHEN** un utilisateur à supprimer détient du matériel
- **THEN** l'API répond 409 avec le nombre d'affectations actives et rien n'est supprimé

#### Scenario: Département avec affectation active
- **WHEN** une affectation active vise un département ou un de ses postes
- **THEN** l'API répond 409 et rien n'est supprimé

### Requirement: Dialogue de vidage dans les écrans
Chaque écran de liste concerné (Équipements, Catégories, Utilisateurs, Départements) SHALL proposer, aux seuls administrateurs, un bouton « Vider la liste » (l'écran Départements propose en plus « Vider les postes ») ouvrant un dialogue qui décrit ce qui sera supprimé, demande le mot de passe, désactive le bouton pendant l'envoi (un seul envoi au double clic) et affiche sur place le refus de l'API (mot de passe faux, liste encore utilisée). Après succès, la liste SHALL être relue et le nombre d'éléments supprimés annoncé. En mode `mock`, le bouton est affiché et l'action SHALL être simulée avec la mention « (simulation) ».

#### Scenario: Mot de passe faux
- **WHEN** l'administrateur saisit un mauvais mot de passe
- **THEN** le dialogue reste ouvert, l'erreur est affichée sous le champ et le champ est vidé et focalisé

#### Scenario: Refus métier
- **WHEN** l'API répond 409
- **THEN** le dialogue explique pourquoi le vidage est impossible, avec le chiffre fourni, et la liste reste intacte

#### Scenario: Bouton masqué
- **WHEN** un utilisateur non administrateur ouvre l'écran
- **THEN** aucun bouton « Vider la liste » n'est affiché
