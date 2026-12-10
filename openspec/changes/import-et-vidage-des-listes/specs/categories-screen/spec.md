# Spec Delta

## Purpose
Donne à l'administrateur un écran pour consulter et gérer les catégories d'équipements, point d'entrée de leur import et de leur vidage.

## ADDED Requirements

### Requirement: Écran Catégories
Une page `/categories`, dans la navigation, SHALL lister les catégories (nom, description, nombre d'équipements), avec recherche et pagination, et permettre à l'administrateur de créer, modifier et supprimer une catégorie via `POST/PATCH/DELETE /categories`. Un nom déjà pris (409) SHALL être signalé sous le champ ; la suppression d'une catégorie qui contient des équipements, refusée par l'API, SHALL être expliquée avec le nombre d'équipements. Les autres rôles ne peuvent pas ouvrir l'écran (page introuvable) ni le voir dans la navigation.

#### Scenario: Création
- **WHEN** l'administrateur crée une catégorie
- **THEN** elle apparaît dans la liste après relecture

#### Scenario: Nom en doublon
- **WHEN** le nom existe déjà
- **THEN** l'erreur est affichée sous le champ nom et les saisies sont conservées

#### Scenario: Suppression refusée
- **WHEN** la catégorie contient des équipements
- **THEN** le dialogue indique qu'elle est utilisée par N équipements et ne supprime rien

#### Scenario: Rôle non administrateur
- **WHEN** un responsable, auditeur ou employé ouvre `/categories`
- **THEN** la page introuvable s'affiche et l'entrée est absente du menu
