# Spec Delta

## Purpose

Met à disposition, sous forme de paquets installables, les tokens de design et les composants d'interface génériques, pour obtenir la même identité visuelle dans plusieurs projets.

## ADDED Requirements

### Requirement: Tokens de design comme source unique
Le design system SHALL fournir un paquet de tokens (couleurs, typographie, espacements, rayons, ombres) pour les thèmes clair et sombre, dont tous les composants tirent leurs valeurs visuelles.

#### Scenario: Changement d'un token
- **WHEN** une valeur de couleur est modifiée dans les tokens
- **THEN** tous les composants publiés reflètent cette valeur après reconstruction, sans modification de leur code

### Requirement: Composants React génériques
Le design system SHALL publier un paquet de composants React génériques et sans logique métier : boutons, champs de saisie, cartes, badges, alertes, fenêtres de confirmation, pagination, saisie de date et graphiques de base.

#### Scenario: Composant sans dépendance métier
- **WHEN** un composant est importé dans un projet qui ignore la gestion d'équipements
- **THEN** il fonctionne sans autre configuration que les tokens

### Requirement: Thèmes clair et sombre
Chaque composant SHALL s'afficher correctement dans les deux thèmes, le thème étant sélectionné par le projet consommateur.

#### Scenario: Bascule de thème
- **WHEN** le projet consommateur active le thème sombre
- **THEN** les composants utilisent les tokens du thème sombre

### Requirement: Accessibilité de base
Les composants interactifs SHALL être utilisables au clavier, exposer un nom accessible et afficher un indicateur de focus visible ; les contrastes du texte SHALL respecter le niveau AA des WCAG.

#### Scenario: Navigation au clavier
- **WHEN** un utilisateur parcourt un formulaire avec la touche Tab
- **THEN** chaque champ et bouton reçoit le focus avec un indicateur visible

### Requirement: Compatibilité des bibliothèques parentes
Le paquet de composants React SHALL déclarer React comme dépendance parente (pair) et ne SHALL pas l'embarquer, afin de ne pas dupliquer React chez le consommateur.

#### Scenario: Un seul React
- **WHEN** un projet installe le paquet de composants
- **THEN** une seule copie de React est présente dans l'application

### Requirement: Composants génériques uniquement
Le design system SHALL NOT contenir de composant dépendant du métier d'un projet (garde de route liée à une session, mise en page d'application, textes d'un domaine), et SHALL NOT reprendre l'ancien thème sombre « Technical Precision ».

#### Scenario: Garde de route
- **WHEN** on parcourt les composants publiés
- **THEN** aucun ne dépend d'une session, d'un rôle ou d'une API de projet

### Requirement: Catalogue de démonstration
Le design system SHALL fournir un catalogue interactif présentant chaque composant dans ses états et ses deux thèmes.

#### Scenario: Composant absent du catalogue
- **WHEN** un composant est ajouté sans entrée au catalogue
- **THEN** la vérification du dépôt échoue
