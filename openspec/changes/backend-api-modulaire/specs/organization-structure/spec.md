# Spec Delta

## Purpose

Gère la structure de l'organisation : les départements et les postes qui en dépendent, auxquels les utilisateurs sont rattachés et auxquels des équipements peuvent être affectés.

## ADDED Requirements

### Requirement: Gestion des départements
Le système SHALL permettre à un administrateur de créer, modifier et supprimer des départements portant un nom unique, une description et un état actif, et à tout utilisateur connecté de les consulter.

#### Scenario: Nom en doublon
- **WHEN** un administrateur crée un département dont le nom existe déjà
- **THEN** l'API refuse avec un code de conflit

#### Scenario: Écriture par un non-administrateur
- **WHEN** un utilisateur non administrateur crée un département
- **THEN** l'API répond 403

### Requirement: Gestion des postes
Le système SHALL permettre à un administrateur de gérer des postes rattachés à un département, dont le nom est unique au sein de ce département, et à tout utilisateur connecté de les consulter.

#### Scenario: Même nom dans deux départements
- **WHEN** deux départements distincts reçoivent chacun un poste du même nom
- **THEN** les deux créations réussissent

#### Scenario: Nom en doublon dans un département
- **WHEN** un poste est créé avec un nom déjà présent dans le même département
- **THEN** l'API refuse avec un code de conflit

### Requirement: Rattachement des utilisateurs
Un utilisateur SHALL pouvoir être rattaché à un département et à un poste, le poste devant appartenir au département choisi.

#### Scenario: Poste d'un autre département
- **WHEN** on rattache un utilisateur à un poste n'appartenant pas à son département
- **THEN** l'API refuse avec `VALIDATION_ERROR`

### Requirement: Suppression d'un département
La suppression d'un département SHALL être refusée s'il a des équipements actuellement affectés ; sinon elle supprime ses postes et détache ses utilisateurs sans les supprimer.

#### Scenario: Département avec affectation active
- **WHEN** un administrateur supprime un département auquel un équipement est affecté
- **THEN** l'API refuse en indiquant les affectations actives

#### Scenario: Département vide d'affectations
- **WHEN** un administrateur supprime un département sans affectation active
- **THEN** ses postes sont supprimés et ses utilisateurs n'ont plus de département

### Requirement: Suppression d'un poste
La suppression d'un poste SHALL être refusée s'il a des affectations actives ; sinon elle détache ses utilisateurs sans les supprimer.

#### Scenario: Poste avec affectation active
- **WHEN** un administrateur supprime un poste auquel un équipement est affecté
- **THEN** l'API refuse en indiquant les affectations actives
