# Spec Delta

## Purpose
Définit le comportement des écrans quand ils sont branchés sur l'API réelle : états d'écran, mutations, erreurs métier, écrans et champs sans équivalent backend.

## ADDED Requirements

### Requirement: Écrans alimentés par l'API
En mode `api`, chaque écran couvert par l'API SHALL afficher les données renvoyées par l'API, avec les quatre états d'écran (chargement, vide, erreur, nominal), la pagination, la recherche, les filtres et le tri envoyés comme paramètres de requête. Les écrans MUST NOT afficher de donnée fictive en mode `api`.

#### Scenario: Liste d'équipements réelle
- **WHEN** un utilisateur ouvre le parc d'équipements en mode `api`
- **THEN** la liste, le total et la pagination viennent de `GET /equipments` et non des jeux de données fictifs

#### Scenario: Requête annulée
- **WHEN** l'utilisateur change de filtre avant la fin de la requête précédente
- **THEN** la réponse obsolète est ignorée et ne remplace jamais le résultat récent

#### Scenario: API en erreur
- **WHEN** l'API répond 500 ou ne répond pas
- **THEN** l'écran affiche l'état d'erreur avec « Réessayer » et conserve la navigation utilisable

### Requirement: Mutations réelles
En mode `api`, les formulaires et dialogues SHALL envoyer la requête correspondante (création, modification, suppression, affectation, transfert, retour, clôture, changement de rôle, désactivation) et confirmer par un message de succès sans la mention « simulation ». Pendant l'envoi, le bouton de validation SHALL être inactif pour empêcher le double envoi. Après succès, les listes concernées SHALL se rafraîchir.

#### Scenario: Création d'un équipement
- **WHEN** l'utilisateur soumet un formulaire valide de nouvel équipement
- **THEN** `POST /equipments` est appelé une seule fois, l'équipement apparaît ensuite dans la liste et la fiche s'ouvre

#### Scenario: Double clic
- **WHEN** l'utilisateur clique deux fois rapidement sur « Enregistrer »
- **THEN** une seule requête est envoyée

### Requirement: Erreurs de l'API affichées au bon endroit
Une erreur de validation de l'API (400 `VALIDATION_ERROR` avec détail par champ) SHALL être rattachée au champ concerné. Une règle métier refusée (par exemple `EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`, `LAST_ADMIN_PROTECTED`, `USER_HAS_ACTIVE_ASSIGNMENTS`) SHALL être expliquée dans la boîte de dialogue ou le formulaire d'origine, avec une action suivante quand elle existe. Une erreur inattendue SHALL afficher un message général sans détail technique.

#### Scenario: Champ invalide côté serveur
- **WHEN** l'API refuse un numéro de série déjà utilisé
- **THEN** le message apparaît sous le champ « Numéro de série » et le focus y est placé

#### Scenario: Dernier administrateur
- **WHEN** l'utilisateur tente de désactiver le dernier administrateur
- **THEN** la boîte de dialogue explique le refus et la désactivation n'a pas lieu

### Requirement: Écrans sans équivalent backend masqués en mode API
En mode `api`, les écrans Maintenance, Rapports et stocks de consommables SHALL être absents de la navigation et leurs adresses SHALL afficher la page « introuvable ». En mode `mock`, ils SHALL rester visibles.

#### Scenario: Navigation en mode API
- **WHEN** la navigation s'affiche en mode `api`
- **THEN** elle ne propose ni Maintenance, ni Rapports, ni stocks de consommables

#### Scenario: Adresse directe
- **WHEN** un utilisateur ouvre `/rapports` en mode `api`
- **THEN** la page « introuvable » s'affiche

### Requirement: Page introuvable unique
En mode `api`, une route inexistante, un écran masqué faute d'équivalent backend et une route interdite au rôle de l'utilisateur SHALL afficher la même page « introuvable », sans aucun indice sur la cause. Cette page SHALL avoir un titre de niveau 1, un lien de retour vers le tableau de bord atteignable au clavier, et MUST NOT provoquer de défilement horizontal, dans les deux thèmes.

#### Scenario: Route inexistante
- **WHEN** un utilisateur connecté ouvre `/adresse-inconnue`
- **THEN** la page « introuvable » s'affiche avec un lien vers le tableau de bord

#### Scenario: Route interdite au rôle
- **WHEN** un utilisateur sans droit d'administration ouvre `/utilisateurs`
- **THEN** la même page « introuvable » s'affiche, sans mention de ses droits

#### Scenario: Retour
- **WHEN** l'utilisateur active le lien de retour
- **THEN** le tableau de bord s'affiche

### Requirement: Champs sans équivalent retirés en mode API
En mode `api`, un champ ou une colonne que l'API ne fournit pas (par exemple responsable ou code d'un département, dernière connexion d'un utilisateur, résultat d'une entrée d'audit) SHALL être masqué, et aucune valeur inventée ne SHALL être affichée à sa place.

#### Scenario: Liste des utilisateurs
- **WHEN** la liste des utilisateurs s'affiche en mode `api`
- **THEN** la colonne « Dernière connexion » est absente
