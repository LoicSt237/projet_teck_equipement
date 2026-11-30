# Spec Delta

## Purpose

Fixe les règles communes de publication des paquets des deux bibliothèques : nom, versionnage, publication automatisée après vérification, et installation par un projet tiers sans configuration particulière.

## ADDED Requirements

### Requirement: Scope de publication unique
Tout paquet publié par les deux bibliothèques SHALL porter le scope `@loicst237` et être publié sur npmjs.com avec un accès public.

#### Scenario: Nom d'un paquet existant
- **WHEN** un paquet auparavant nommé `@design-system/react` est publié
- **THEN** il l'est sous un nom `@loicst237/...` et aucun paquet n'est publié sous `@design-system`

### Requirement: Installation sans authentification
Un projet tiers SHALL pouvoir installer n'importe quel paquet publié avec une simple commande d'installation, sans jeton ni fichier de configuration de registre.

#### Scenario: Installation dans un projet vierge
- **WHEN** un projet sans `.npmrc` installe un paquet `@loicst237/...`
- **THEN** l'installation réussit

### Requirement: Versionnage sémantique
Chaque paquet SHALL suivre le versionnage sémantique : un changement incompatible incrémente la version majeure, un ajout compatible la mineure, une correction la révision. Chaque changement destiné à une publication SHALL être déclaré par une note de version.

#### Scenario: Changement incompatible
- **WHEN** une signature publique d'un paquet change de façon incompatible
- **THEN** la note de version déclare une montée majeure de ce paquet

### Requirement: Publication indépendante par paquet
Les paquets d'un même dépôt SHALL être versionnés et publiés indépendamment : modifier un paquet ne SHALL pas imposer une nouvelle version d'un paquet qui n'en dépend pas.

#### Scenario: Paquet non concerné
- **WHEN** seul `@loicst237/errors` est modifié
- **THEN** seuls ce paquet et ses dépendants reçoivent une nouvelle version

### Requirement: Publication uniquement après vérification
La publication SHALL être déclenchée automatiquement depuis la branche principale et SHALL n'avoir lieu que si la compilation, le lint et les tests de tous les paquets réussissent.

#### Scenario: Tests en échec
- **WHEN** un test échoue sur la branche principale
- **THEN** aucune version n'est publiée

### Requirement: Secret de publication protégé
Le jeton de publication SHALL être conservé comme secret du dépôt et SHALL NOT apparaître dans le code, les journaux ni les paquets publiés.

#### Scenario: Journaux de publication
- **WHEN** la publication s'exécute
- **THEN** le jeton n'est affiché dans aucun journal

### Requirement: Contenu publié minimal
Un paquet publié SHALL contenir uniquement ses fichiers compilés, ses déclarations de types, sa licence et sa documentation, et SHALL NOT contenir de secret, de fichier d'environnement ni de donnée propre à un projet.

#### Scenario: Inspection du paquet
- **WHEN** on liste le contenu d'un paquet avant publication
- **THEN** il ne contient ni `.env`, ni sources de test, ni fichier propre à un projet
