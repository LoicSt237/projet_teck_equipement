# Spec Delta

## Purpose

Permet de mener des campagnes d'inventaire : lister les équipements à vérifier, pointer chacun comme trouvé ou manquant, puis clôturer la campagne.

## ADDED Requirements

### Requirement: Création d'une campagne
Le système SHALL permettre à un `ADMIN`, un `RESPONSABLE` ou un `AUDITEUR` de créer une campagne portant un titre, avec le statut `IN_PROGRESS`, une date de début et l'identité de son créateur.

#### Scenario: Création réussie
- **WHEN** un auditeur crée une campagne avec un titre valide
- **THEN** la campagne existe en statut `IN_PROGRESS` avec lui pour créateur

#### Scenario: Création par un employé
- **WHEN** un utilisateur `EMPLOYE` tente de créer une campagne
- **THEN** l'API répond 403

### Requirement: Ajout d'équipements à une campagne
Le système SHALL permettre d'ajouter à une campagne en cours des équipements existants, chacun au plus une fois par campagne, avec l'état initial « non trouvé ».

#### Scenario: Équipement déjà présent
- **WHEN** on ajoute deux fois le même équipement à la même campagne
- **THEN** la seconde tentative est refusée avec un code de conflit

#### Scenario: Équipement inexistant
- **WHEN** l'équipement n'existe pas
- **THEN** l'API refuse avec une ressource introuvable

### Requirement: Pointage d'un équipement
Le système SHALL permettre de marquer un équipement d'une campagne en cours comme trouvé ou non trouvé, avec une note facultative, et d'enregistrer la date de vérification.

#### Scenario: Équipement trouvé
- **WHEN** un utilisateur autorisé pointe un équipement comme trouvé
- **THEN** la ligne porte `found: true` et une date de vérification

### Requirement: Clôture d'une campagne
Le système SHALL permettre à un `ADMIN` ou un `RESPONSABLE` de clôturer une campagne : son statut passe à `COMPLETED` avec une date de fin. Une campagne clôturée SHALL NOT accepter d'ajout ni de pointage.

#### Scenario: Pointage après clôture
- **WHEN** on pointe un équipement d'une campagne `COMPLETED`
- **THEN** l'API refuse avec un code indiquant que la campagne est clôturée

#### Scenario: Clôture par un auditeur
- **WHEN** un `AUDITEUR` tente de clôturer une campagne
- **THEN** l'API répond 403

### Requirement: Consultation des campagnes
Le système SHALL fournir la liste des campagnes et le détail d'une campagne avec ses lignes (équipement, trouvé ou non, note, date de vérification) et un décompte des équipements trouvés et manquants.

#### Scenario: Détail d'une campagne
- **WHEN** un utilisateur autorisé ouvre une campagne
- **THEN** il voit ses lignes et les totaux trouvés et manquants
