# Spec Delta

## Purpose
Rend l'application installable sur l'écran d'accueil d'un téléphone ou d'un ordinateur, sans jamais servir de données depuis un cache, et guide l'utilisateur pour l'installer et la tenir à jour.

## ADDED Requirements

### Requirement: Application installable
L'application SHALL déclarer un manifeste valide (nom, nom court, langue française, `start_url` sur l'accueil, `scope` sur toute l'application, affichage `standalone`, couleurs de fond et de thème) avec des icônes 192 et 512 px, une icône « maskable » et une icône pour iOS, ainsi qu'une balise `theme-color` pour les thèmes clair et sombre. Un service worker SHALL être enregistré en production pour satisfaire aux critères d'installation.

#### Scenario: Critères d'installation
- **WHEN** la version de production est servie en HTTPS (ou sur `localhost`)
- **THEN** le navigateur la reconnaît comme installable (manifeste, icônes et service worker valides, sans erreur de console)

#### Scenario: Ouverture après installation
- **WHEN** l'utilisateur ouvre l'application depuis son écran d'accueil
- **THEN** elle s'affiche en plein écran, sans barre d'adresse, sur l'accueil (ou sur la page de connexion si la session a expiré)

### Requirement: Aucun cache de données
Le service worker MUST NOT mettre en cache de réponse de l'API ni de page contenant des données, et MUST NOT intercepter les requêtes d'authentification. Il SHALL se limiter à ce qui est nécessaire à l'installation et à l'écran « connexion requise ».

#### Scenario: Données toujours fraîches
- **WHEN** l'utilisateur affiche une liste puis qu'un autre utilisateur la modifie
- **THEN** le rechargement montre la version actuelle du serveur, jamais une copie du service worker

#### Scenario: Déconnexion
- **WHEN** l'utilisateur se déconnecte
- **THEN** aucune donnée de sa session ne subsiste dans un cache du navigateur géré par l'application

### Requirement: Écran « connexion requise »
Quand le réseau est indisponible au chargement de l'application, l'utilisateur SHALL voir un écran dédié (titre, explication en une phrase, bouton « Réessayer ») et non un écran blanc ou la page d'erreur du navigateur. Une perte de réseau en cours d'utilisation SHALL afficher un message sur place, sans perdre la saisie en cours.

#### Scenario: Ouverture sans réseau
- **WHEN** l'application installée est ouverte sans connexion
- **THEN** l'écran « connexion requise » s'affiche avec « Réessayer »

#### Scenario: Retour du réseau
- **WHEN** l'utilisateur touche « Réessayer » et que le réseau est revenu
- **THEN** l'application se charge normalement

#### Scenario: Perte de réseau pendant un envoi
- **WHEN** le réseau tombe pendant l'enregistrement d'un formulaire
- **THEN** le message « Serveur injoignable » s'affiche et les saisies sont conservées

### Requirement: Invitation à installer
L'application SHALL proposer l'installation : sur les navigateurs qui fournissent l'invite (Chrome, Edge, Android), un bouton déclenche l'invite native ; sur Safari (iPhone, iPad), qui n'en fournit pas, un panneau explique « Partager » puis « Sur l'écran d'accueil ». L'invitation MUST NOT s'afficher dans l'application déjà installée, SHALL pouvoir être écartée, et ne SHALL pas réapparaître avant 30 jours après avoir été écartée.

#### Scenario: Chrome ou Android
- **WHEN** le navigateur signale que l'application est installable
- **THEN** un bouton « Installer l'application » est proposé et ouvre l'invite native

#### Scenario: Safari
- **WHEN** l'application est ouverte dans Safari sur iPhone, hors mode installé
- **THEN** un panneau d'explication en deux étapes illustrées est proposé

#### Scenario: Déjà installée
- **WHEN** l'application s'exécute en mode installé
- **THEN** aucune invitation n'est affichée

#### Scenario: Écartée
- **WHEN** l'utilisateur écarte l'invitation
- **THEN** elle ne réapparaît pas avant 30 jours

### Requirement: Mise à jour
Quand une nouvelle version est disponible, l'application SHALL afficher un bandeau « Nouvelle version disponible » avec un bouton « Recharger ». Le rechargement MUST NOT être imposé : il ne SHALL jamais interrompre une saisie, un envoi ou un scan en cours.

#### Scenario: Version disponible
- **WHEN** une nouvelle version a été déployée et détectée
- **THEN** le bandeau s'affiche et l'application continue de fonctionner normalement

#### Scenario: Saisie en cours
- **WHEN** l'utilisateur est en train de remplir un formulaire au moment où la mise à jour est détectée
- **THEN** la page n'est pas rechargée ; seul le bandeau apparaît

### Requirement: Service du manifeste et du service worker
Le serveur de production SHALL servir le manifeste avec le type `application/manifest+json` et le service worker avec un type JavaScript, tous deux sans cache long (revalidation à chaque chargement), pour que les mises à jour soient détectées.

#### Scenario: En-têtes
- **WHEN** le navigateur demande `/sw.js` et le manifeste
- **THEN** les réponses portent le bon type et `Cache-Control: no-cache`
