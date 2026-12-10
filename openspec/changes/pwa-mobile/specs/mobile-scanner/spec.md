# Spec Delta

## Purpose
Adapte le scanner au terrain : plein écran sur téléphone, résultat lisible d'un coup d'œil, avancement de l'inventaire toujours visible, et états d'échec de la caméra expliqués.

## ADDED Requirements

### Requirement: Scanner plein écran sur téléphone
Sur écran étroit, l'écran du scanner SHALL afficher le flux de la caméra sur toute la largeur, avec un cadre de visée, la lampe torche et le choix de la caméra à portée du pouce, et un champ de saisie du numéro d'inventaire replié mais toujours accessible. Le défilement de la page MUST NOT déplacer le flux pendant un scan.

#### Scenario: Visée
- **WHEN** l'utilisateur ouvre le scanner sur téléphone
- **THEN** le flux occupe la largeur de l'écran, le cadre de visée est visible et la barre basse reste utilisable

#### Scenario: Saisie de secours
- **WHEN** l'utilisateur touche « Saisir un numéro »
- **THEN** un champ de saisie s'ouvre au-dessus du clavier sans masquer le bouton de validation

### Requirement: Résultat de scan en feuille basse
Après un scan réussi, le résultat SHALL s'afficher dans une feuille qui monte du bas de l'écran (nom, numéro d'inventaire, détenteur, localisation, état et accès à la fiche) sans masquer le cadre de visée, et le scanner SHALL rester prêt pour le suivant. La feuille SHALL se refermer d'un geste ou après avoir été traitée, et le résultat SHALL être annoncé aux lecteurs d'écran.

#### Scenario: Scan simple
- **WHEN** un équipement est scanné
- **THEN** la feuille présente son résumé et un bouton vers la fiche, et un nouveau scan peut suivre immédiatement

#### Scenario: Plusieurs scans rapprochés
- **WHEN** deux équipements différents sont scannés à quelques secondes d'écart
- **THEN** la feuille montre le plus récent et l'historique des derniers scans reste consultable

### Requirement: Avancement de l'inventaire toujours visible
En mode inventaire sur téléphone, le compteur « vérifiés / attendus » et le nom de la campagne SHALL rester visibles en permanence pendant le scan, et le retour de chaque pointage (réussite, déjà vérifié, hors campagne, campagne clôturée) SHALL être perceptible sans lire un long texte : couleur ET icône ET libellé, avec bip et vibration quand l'appareil le permet.

#### Scenario: Pointage réussi
- **WHEN** un équipement de la campagne est scanné
- **THEN** le compteur avance et un retour de succès bref s'affiche

#### Scenario: Hors campagne
- **WHEN** un équipement qui n'est pas dans la campagne est scanné
- **THEN** un retour d'erreur explicite s'affiche et le compteur ne change pas

### Requirement: États de la caméra
Chaque état d'échec de la caméra (permission refusée, aucune caméra, caméra utilisée ailleurs, page non sécurisée) SHALL avoir un écran mobile dédié avec une phrase d'explication, la marche à suivre pour l'état concerné et le champ de saisie du numéro d'inventaire, sans bloquer l'accès au reste de l'application.

#### Scenario: Permission refusée dans la PWA installée
- **WHEN** l'utilisateur a refusé la caméra et ouvre le scanner
- **THEN** l'écran explique comment l'autoriser dans les réglages du téléphone et propose la saisie

### Requirement: Vérification en émulation mobile
Le parcours de scan (ouverture, lecture d'un QR code par la caméra simulée, résultat, pointage) SHALL être vérifié automatiquement en émulation d'un iPhone et d'un Pixel, aux largeurs de 360, 390 et 430 px, sans défilement horizontal et sans violation d'accessibilité grave.

#### Scenario: Émulation iPhone
- **WHEN** le jeu de tests lance le parcours de scan en émulation iPhone avec la caméra simulée
- **THEN** l'équipement est identifié, la feuille de résultat s'affiche et le pointage est enregistré
