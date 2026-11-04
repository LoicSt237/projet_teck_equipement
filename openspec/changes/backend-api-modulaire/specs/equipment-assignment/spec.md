# Spec Delta

## Purpose

Gère l'attribution des équipements à des bénéficiaires (utilisateur, département ou poste), leur transfert entre utilisateurs et leur retour, en garantissant qu'un équipement n'a jamais plus d'une affectation active.

## ADDED Requirements

### Requirement: Affectation polymorphe
Le système SHALL permettre d'affecter un équipement à un bénéficiaire désigné par un type (`USER`, `DEPARTMENT` ou `POSITION`) et un identifiant, avec une date de retour prévue, une condition de remise et des notes facultatives, et SHALL passer l'équipement au statut `ASSIGNED`.

#### Scenario: Affectation à un département
- **WHEN** un équipement disponible est affecté au type `DEPARTMENT` avec l'identifiant d'un département existant
- **THEN** une affectation `ACTIVE` est créée et l'équipement devient `ASSIGNED`

#### Scenario: Bénéficiaire inexistant
- **WHEN** le bénéficiaire désigné n'existe pas ou est inactif
- **THEN** l'API refuse l'affectation et l'équipement garde son statut

#### Scenario: Équipement non disponible
- **WHEN** l'équipement est déjà affecté ou n'est pas `AVAILABLE`
- **THEN** l'API refuse avec le code `EQUIPMENT_NOT_AVAILABLE`

### Requirement: Une seule affectation active par équipement
Le système SHALL garantir, y compris sous requêtes concurrentes, qu'un équipement a au plus une affectation `ACTIVE`.

#### Scenario: Deux affectations simultanées
- **WHEN** deux requêtes affectent le même équipement au même instant
- **THEN** une seule réussit et l'autre est refusée

### Requirement: Affectation groupée tout ou rien
Le système SHALL permettre d'affecter plusieurs équipements à un même bénéficiaire en une seule opération atomique : si un équipement est introuvable ou indisponible, aucune affectation n'est créée et la réponse liste chaque équipement refusé avec sa raison.

#### Scenario: Lot avec un équipement indisponible
- **WHEN** un lot de trois équipements dont un déjà affecté est soumis
- **THEN** l'API refuse l'ensemble avec `BULK_ASSIGNMENT_REFUSED` détaillant cet équipement et aucun statut ne change

#### Scenario: Lot valide
- **WHEN** tous les équipements du lot sont disponibles
- **THEN** une affectation active est créée pour chacun et tous passent à `ASSIGNED`

### Requirement: Transfert entre utilisateurs
Le système SHALL permettre de transférer une affectation active à un autre utilisateur actif : l'affectation d'origine passe à `TRANSFERRED`, un enregistrement de transfert (origine, destination, motif, date) est conservé et une nouvelle affectation `ACTIVE` est créée.

#### Scenario: Transfert réussi
- **WHEN** une affectation active est transférée vers un utilisateur valide
- **THEN** l'ancienne devient `TRANSFERRED` et une nouvelle `ACTIVE` existe pour le destinataire

#### Scenario: Affectation non active
- **WHEN** on transfère une affectation déjà retournée ou transférée
- **THEN** l'API refuse avec `ASSIGNMENT_NOT_ACTIVE`

### Requirement: Retour d'un équipement
Le système SHALL permettre d'enregistrer le retour d'une affectation avec une condition `GOOD`, `DAMAGED` ou `LOST` et une note ; l'affectation passe à `RETURNED`, et l'équipement redevient `AVAILABLE` si la condition est `GOOD` et passe `IN_MAINTENANCE` sinon.

#### Scenario: Retour en bon état
- **WHEN** un retour est enregistré avec la condition `GOOD`
- **THEN** l'équipement devient `AVAILABLE`

#### Scenario: Retour endommagé
- **WHEN** un retour est enregistré avec la condition `DAMAGED`
- **THEN** l'équipement passe `IN_MAINTENANCE`

#### Scenario: Double retour
- **WHEN** on retourne une affectation déjà retournée
- **THEN** l'API refuse avec `ASSIGNMENT_ALREADY_RETURNED`

### Requirement: Consultation des affectations
Le système SHALL fournir la liste filtrable des affectations (équipement, bénéficiaire, statut) enrichie du nom de l'équipement et du bénéficiaire, le détail d'une affectation, et un résumé des affectations actives (une entrée par équipement affecté).

#### Scenario: Détail inexistant
- **WHEN** on demande une affectation inconnue
- **THEN** l'API répond 404 `ASSIGNMENT_NOT_FOUND`

### Requirement: Traçabilité des affectations
Chaque création, transfert et retour d'affectation SHALL être consigné dans le journal d'audit avec l'auteur de l'action, une seule entrée par opération groupée.

#### Scenario: Affectation groupée
- **WHEN** un lot de cinq équipements est affecté
- **THEN** une seule entrée d'audit `ASSIGNMENTS_CREATED` mentionne les cinq équipements
