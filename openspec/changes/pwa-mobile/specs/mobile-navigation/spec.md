# Spec Delta

## Purpose
Donne à la navigation mobile la forme d'un outil de terrain : le scanner est l'action principale, atteignable au pouce, et rien ne passe sous les zones système du téléphone.

## ADDED Requirements

### Requirement: Barre basse avec le scanner au centre
Sur écran étroit (moins de 1024 px), la barre basse SHALL proposer, dans cet ordre, Accueil, Parc, **Scanner** (action centrale mise en valeur), Inventaires et Plus. Le scanner SHALL être accessible en un seul geste depuis n'importe quel écran. Un rôle qui n'a pas accès aux inventaires SHALL voir une barre sans cette destination, le scanner restant au centre. Les autres destinations (Affectations, Départements, Utilisateurs, Audit, Paramètres…) SHALL rester dans « Plus ».

#### Scenario: Responsable
- **WHEN** un responsable ouvre l'application sur téléphone
- **THEN** la barre affiche Accueil, Parc, Scanner, Inventaires, Plus, le scanner étant l'élément central

#### Scenario: Employé
- **WHEN** un employé ouvre l'application sur téléphone
- **THEN** la barre n'affiche pas Inventaires et le scanner reste central

#### Scenario: Un geste
- **WHEN** l'utilisateur est sur la fiche d'un équipement
- **THEN** il ouvre le scanner en touchant une seule fois la barre basse

### Requirement: Zones sûres et cibles tactiles
L'application SHALL occuper tout l'écran des téléphones à encoche (`viewport-fit=cover`) sans que le contenu ni la barre basse passent sous l'encoche, la barre d'état ou l'indicateur de geste. Toutes les cibles tactiles de la barre basse et des actions principales SHALL mesurer au moins 44 px, avec un espacement qui évite les touches accidentelles.

#### Scenario: iPhone avec indicateur de geste
- **WHEN** l'application installée s'affiche sur un téléphone à indicateur de geste
- **THEN** la barre basse laisse l'espace de l'indicateur et aucun libellé n'est masqué

#### Scenario: Orientation paysage
- **WHEN** le téléphone passe en paysage
- **THEN** le contenu reste à l'intérieur des zones sûres latérales

### Requirement: Pas de débordement ni de zoom subi
Aux largeurs de 360, 390 et 430 px, aucun écran ne SHALL défiler horizontalement. Les champs de saisie MUST NOT déclencher le zoom automatique de iOS (16 px minimum), sans pour autant interdire le zoom de l'utilisateur.

#### Scenario: Trois largeurs
- **WHEN** un écran de l'application est affiché à 360, 390 et 430 px
- **THEN** la largeur du document ne dépasse pas celle de la fenêtre
