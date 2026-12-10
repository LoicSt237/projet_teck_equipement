# Spec Delta

## Purpose
Fournit des maquettes mobiles fidèles, testables dans le vrai navigateur, avant et pendant la mise en œuvre de l'expérience PWA.

## ADDED Requirements

### Requirement: Galerie de maquettes mobiles
Une page `/design/mobile` SHALL présenter, dans un cadre de téléphone aux largeurs de 360, 390 et 430 px, les écrans mobiles suivants avec des données fictives : navigation et barre basse, scanner plein écran, résultat de scan en feuille basse, pointage d'une campagne, accueil réduit, invitation à installer (Chrome et Safari), écran « connexion requise », bandeau de mise à jour, et les quatre états d'échec de la caméra. La galerie MUST NOT appeler l'API et SHALL fonctionner dans les deux modes de données.

#### Scenario: Les trois largeurs
- **WHEN** l'utilisateur ouvre la galerie
- **THEN** chaque écran est visible aux trois largeurs, sans défilement horizontal

#### Scenario: États
- **WHEN** l'utilisateur choisit un état (chargement, vide, erreur, hors ligne)
- **THEN** l'écran correspondant s'affiche dans le cadre

### Requirement: Maquettes bâties sur le design system
Les maquettes SHALL réutiliser les jetons et composants existants (couleurs, typographie, espacements, thèmes clair et sombre) et être conformes à WCAG 2.1 AA : contrastes, cibles de 44 px, focus visible, couleur jamais seule porteuse de l'information. Chaque écran SHALL être relu dans les deux thèmes.

#### Scenario: Thème sombre
- **WHEN** le thème sombre est actif
- **THEN** chaque maquette respecte les contrastes et le QR code reste noir sur blanc

### Requirement: Maquettes réutilisées par l'application
Les écrans de la galerie SHALL être les composants réels de l'application alimentés par des données fictives, et non des images ou des copies : une correction faite sur l'écran réel corrige la maquette, et réciproquement.

#### Scenario: Une seule source
- **WHEN** le composant du résultat de scan est modifié
- **THEN** la galerie et le scanner réel montrent la même modification

### Requirement: Captures de référence
Le jeu de tests SHALL produire des captures de chaque maquette aux trois largeurs et dans les deux thèmes, et vérifier l'absence de débordement horizontal et de violation d'accessibilité grave sur chacune.

#### Scenario: Audit
- **WHEN** le jeu de tests de la galerie est lancé
- **THEN** aucune maquette ne déborde ni ne présente de violation axe grave ou critique
