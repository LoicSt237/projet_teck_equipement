# design-system Specification

## Purpose
TBD - created by archiving change frontend-design-system-maquettes. Update Purpose after archive.

## Requirements

### Requirement: Jetons de design centralisés
Le système SHALL définir toutes les valeurs visuelles (couleurs, typographie, espacement, rayons, élévations, durées et courbes d'animation) comme jetons nommés en un seul endroit. Aucun écran ni composant MUST NOT contenir de valeur de couleur, de taille ou de durée codée en dur en dehors de ces jetons.

#### Scenario: Modifier une couleur de marque
- **WHEN** la valeur du jeton de couleur principale est modifiée
- **THEN** tous les boutons, liens actifs et indicateurs principaux changent de couleur sans autre modification

#### Scenario: Détecter une valeur codée en dur
- **WHEN** un fichier d'écran ou de composant contient une couleur hexadécimale littérale
- **THEN** la vérification de qualité du frontend échoue et signale ce fichier

### Requirement: Thèmes clair et sombre
Le système SHALL fournir un thème clair et un thème sombre complets, ainsi qu'un mode « système » qui suit la préférence du système d'exploitation. Le choix de l'utilisateur SHALL être mémorisé dans le navigateur et appliqué avant le premier affichage pour éviter un éclair de mauvais thème.

#### Scenario: Premier chargement sans préférence enregistrée
- **WHEN** un utilisateur ouvre l'application sans choix mémorisé et que son système est en mode sombre
- **THEN** l'application s'affiche en thème sombre

#### Scenario: Choix explicite mémorisé
- **WHEN** l'utilisateur choisit le thème clair puis recharge la page
- **THEN** l'application s'affiche en thème clair, quelle que soit la préférence du système

#### Scenario: Stockage du navigateur indisponible
- **WHEN** le navigateur refuse l'accès au stockage local
- **THEN** l'application s'affiche quand même, avec le thème du système, sans erreur visible

### Requirement: Contrastes et accessibilité
Dans chaque thème, le texte courant SHALL avoir un rapport de contraste d'au moins 4,5:1 avec son fond, le texte de grande taille et les éléments d'interface (bordures de champs, icônes porteuses de sens) d'au moins 3:1. Chaque élément interactif SHALL avoir un indicateur de focus clavier visible. La signification d'un état (succès, avertissement, erreur) MUST NOT reposer uniquement sur la couleur.

#### Scenario: Navigation au clavier
- **WHEN** l'utilisateur parcourt un écran avec la touche Tab
- **THEN** chaque élément interactif affiche un contour de focus visible, dans l'ordre logique de lecture

#### Scenario: Badge de statut
- **WHEN** un badge indique un statut (disponible, affecté, en maintenance, perdu)
- **THEN** il affiche un libellé textuel et une icône en plus de sa couleur

### Requirement: Hiérarchie typographique
Le système SHALL définir une échelle typographique nommée (affichage, titres de niveaux 1 à 3, corps, légende, étiquette technique) avec taille, graisse, interligne et espacement des lettres. Les identifiants techniques (numéros de série, codes d'inventaire, horodatages) SHALL utiliser la police à chasse fixe du système. La taille du corps de texte MUST NOT descendre sous 14 px sur mobile, et les champs de saisie sous 16 px.

#### Scenario: Numéro de série dans un tableau
- **WHEN** un numéro de série est affiché dans une liste
- **THEN** il est rendu avec la police à chasse fixe

### Requirement: Échelle d'espacement et grille
Le système SHALL définir une échelle d'espacement basée sur un pas de 4 px et une grille adaptative à 4 colonnes (mobile), 8 colonnes (tablette) et 12 colonnes (bureau). Les marges et gouttières SHALL être celles de l'échelle.

#### Scenario: Passage du bureau au mobile
- **WHEN** la largeur de la fenêtre passe sous le seuil mobile
- **THEN** la grille passe à 4 colonnes et les marges latérales se réduisent à la valeur mobile de l'échelle

### Requirement: Mouvement et animations
Le système SHALL définir des durées (rapide, standard, lente) et des courbes d'animation nommées, et les utiliser pour les transitions de survol, l'ouverture des modales et menus, l'entrée des listes, le changement de thème et le chargement. Une animation MUST NOT dépasser 400 ms hors indicateurs de chargement. Lorsque l'utilisateur a demandé la réduction des animations, le système SHALL remplacer les mouvements par des changements instantanés ou de simples fondus, sans perte d'information.

#### Scenario: Ouverture d'une modale
- **WHEN** l'utilisateur ouvre une modale
- **THEN** elle apparaît avec une transition de fondu et de léger déplacement, et le focus est placé dedans

#### Scenario: Réduction des animations demandée
- **WHEN** le système d'exploitation de l'utilisateur signale la préférence « réduire les animations »
- **THEN** aucune animation de déplacement ou de mise à l'échelle n'est jouée

### Requirement: Composants réutilisables et états interactifs
Le système SHALL fournir une bibliothèque de composants réutilisables couvrant au minimum : bouton, champ de saisie, liste déroulante, case à cocher, interrupteur, badge de statut, carte, tableau, pagination, onglets, modale, menu, infobulle, notification, barre latérale, barre de navigation mobile et squelette de chargement. Chaque composant interactif SHALL gérer les états repos, survol, focus clavier, actif, désactivé et, le cas échéant, chargement et erreur.

#### Scenario: Bouton en chargement
- **WHEN** un bouton est en état de chargement
- **THEN** il affiche un indicateur, ne réagit plus aux clics et conserve sa largeur

#### Scenario: Champ en erreur
- **WHEN** un champ de saisie est en erreur
- **THEN** il affiche une bordure d'erreur, une icône et un message d'erreur textuel associé au champ

### Requirement: Catalogue de design
Le système SHALL fournir une page de catalogue qui présente les jetons, chaque composant et chacun de ses états, dans les deux thèmes, sans nécessiter de données ni de connexion.

#### Scenario: Consulter les états d'un composant
- **WHEN** un membre de l'équipe ouvre le catalogue
- **THEN** il voit le composant dans tous ses états et peut basculer entre thème clair et thème sombre
