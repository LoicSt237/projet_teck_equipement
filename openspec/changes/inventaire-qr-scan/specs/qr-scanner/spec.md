# Spec Delta

## Purpose
Permet de scanner le QR code d'un équipement avec la caméra d'un PC ou d'un téléphone, ou de saisir son numéro, pour ouvrir sa fiche ou pointer un inventaire.

## ADDED Requirements

### Requirement: Lecture par la caméra
L'écran `/scanner` SHALL lire les QR codes avec la caméra de l'appareil (webcam du PC ou caméra du téléphone) sur les navigateurs courants, proposer le choix de la caméra (arrière par défaut sur téléphone), la lampe torche quand l'appareil la permet, et arrêter la caméra en quittant l'écran. Quand la caméra est inutilisable (permission refusée, absente, page non sécurisée, déjà utilisée), l'écran SHALL l'expliquer en une phrase avec la marche à suivre et proposer la saisie manuelle, sans bloquer le reste de l'écran.

#### Scenario: Scan d'un QR d'équipement
- **WHEN** la caméra voit le QR code d'un équipement connu
- **THEN** l'équipement est identifié en moins de deux secondes et l'écran réagit une seule fois (pas de répétition tant que le même QR reste devant la caméra)

#### Scenario: Permission refusée
- **WHEN** l'utilisateur refuse l'accès à la caméra
- **THEN** l'écran explique comment l'autoriser et affiche la saisie manuelle

#### Scenario: Page non sécurisée
- **WHEN** l'écran est ouvert en HTTP sur une adresse autre que localhost
- **THEN** l'écran indique que la caméra exige HTTPS et affiche la saisie manuelle

#### Scenario: Quitter l'écran
- **WHEN** l'utilisateur quitte l'écran ou change d'onglet
- **THEN** la caméra est arrêtée

### Requirement: Saisie manuelle et lecteur externe
L'écran SHALL toujours proposer un champ de saisie du numéro d'inventaire (avec ou sans « INV- », insensible à la casse) qui accepte aussi la lecture d'un lecteur de code-barres USB ou Bluetooth (saisie suivie de Entrée), avec le même effet qu'un scan.

#### Scenario: Numéro saisi
- **WHEN** l'utilisateur saisit `42` ou `inv-0042` puis valide
- **THEN** l'équipement `INV-0042` est identifié comme par un scan

#### Scenario: Numéro inconnu
- **WHEN** le numéro n'existe pas
- **THEN** un message « Équipement introuvable » s'affiche et le champ reste prêt pour une nouvelle saisie

### Requirement: Scan simple
Hors mode inventaire, un scan SHALL afficher un résumé de l'équipement (nom, numéro d'inventaire, détenteur, service, localisation, état) avec l'accès à sa fiche complète.

#### Scenario: Résumé après scan
- **WHEN** un équipement est scanné
- **THEN** son résumé s'affiche avec un bouton vers sa fiche et le scanner reste prêt pour le suivant

### Requirement: Mode inventaire
Le scanner SHALL permettre de choisir une campagne en cours ; chaque scan SHALL alors pointer l'équipement comme trouvé dans cette campagne, avec un retour sonore et une vibration quand l'appareil le permet, le compteur « vérifiés / attendus » mis à jour, et la liste des derniers pointages. Un équipement déjà pointé SHALL être signalé sans doublon ; un équipement absent de la campagne SHALL être refusé avec un message clair. Le pointage SHALL pouvoir indiquer la localisation constatée quand elle diffère de celle enregistrée.

#### Scenario: Pointage
- **WHEN** un équipement de la campagne est scanné
- **THEN** il est marqué trouvé avec la date du pointage et le compteur augmente de un

#### Scenario: Équipement déjà pointé
- **WHEN** le même équipement est scanné une seconde fois
- **THEN** un message « déjà vérifié » s'affiche et le compteur ne change pas

#### Scenario: Équipement hors campagne
- **WHEN** un équipement qui ne figure pas dans la campagne est scanné
- **THEN** il est refusé avec un message, sans être ajouté

#### Scenario: Autre localisation
- **WHEN** l'utilisateur indique une localisation différente de celle enregistrée lors du pointage
- **THEN** la ligne est marquée « autre localisation » avec la localisation constatée

#### Scenario: Campagne clôturée
- **WHEN** la campagne choisie est clôturée
- **THEN** le scan est refusé avec le message de clôture

### Requirement: Droits d'accès au scanner
L'écran `/scanner` SHALL être réservé aux rôles pouvant lire les inventaires pour le mode inventaire ; le scan simple SHALL être ouvert à tout utilisateur connecté. Les autres cas affichent la page introuvable.

#### Scenario: Employé
- **WHEN** un employé ouvre `/scanner`
- **THEN** il peut scanner pour consulter une fiche mais le choix d'une campagne n'est pas proposé
