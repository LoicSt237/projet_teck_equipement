# Spec Delta

## Purpose

Tient le référentiel des équipements, de leurs catégories et de leurs fournisseurs, avec le cycle de vie d'un équipement (statut, état de fonctionnement, dates de service) et son image.

## ADDED Requirements

### Requirement: Fiche équipement
Le système SHALL permettre de créer et modifier un équipement avec un nom (2 caractères minimum), un numéro de série unique (3 caractères minimum), une catégorie obligatoire et, facultativement, un fournisseur, une marque, un modèle, un code-barres, un emplacement, une date et un prix d'achat, une fin de garantie, des notes et une image.

#### Scenario: Création réussie
- **WHEN** un utilisateur autorisé crée un équipement avec des données valides
- **THEN** l'équipement existe avec le statut `AVAILABLE` et l'état `FONCTIONNEL` par défaut

#### Scenario: Numéro de série en doublon
- **WHEN** un équipement est créé avec un numéro de série déjà utilisé
- **THEN** l'API refuse avec un code de conflit

#### Scenario: Catégorie inexistante
- **WHEN** la catégorie fournie n'existe pas
- **THEN** l'API refuse avec une erreur de validation ou de ressource introuvable

### Requirement: Statut d'un équipement
Le statut d'un équipement SHALL appartenir à `AVAILABLE`, `ASSIGNED`, `IN_MAINTENANCE`, `RETIRED` ou `A_COMPLETER`. Le statut `ASSIGNED` SHALL être posé et retiré uniquement par le module d'affectation.

#### Scenario: Statut inconnu
- **WHEN** une requête fournit un statut hors de cette liste
- **THEN** l'API répond 400 `VALIDATION_ERROR`

#### Scenario: Passage manuel à ASSIGNED
- **WHEN** un utilisateur tente de passer un équipement à `ASSIGNED` par modification directe
- **THEN** l'API refuse l'opération

### Requirement: État de fonctionnement indépendant du statut
Le système SHALL conserver pour chaque équipement un état `FONCTIONNEL` ou `NON_FONCTIONNEL`, indépendant de son statut.

#### Scenario: Équipement affecté mais en panne
- **WHEN** un équipement affecté est marqué `NON_FONCTIONNEL`
- **THEN** son statut reste `ASSIGNED`

### Requirement: Cohérence des dates de service
La date de mise hors service d'un équipement SHALL NOT précéder sa date de mise en service lorsque les deux sont fournies.

#### Scenario: Dates incohérentes
- **WHEN** une requête fournit une mise hors service antérieure à la mise en service
- **THEN** l'API répond 400 `VALIDATION_ERROR` sur `decommissionedAt`

### Requirement: Consultation, recherche et tri
Le système SHALL fournir une liste paginée d'équipements filtrable par recherche texte (nom, numéro de série), statut, catégorie et fournisseur, ainsi que le détail d'un équipement par identifiant, et une recherche en lot par identifiants.

#### Scenario: Filtre par statut
- **WHEN** un client demande les équipements `AVAILABLE`
- **THEN** seuls les équipements disponibles sont renvoyés

### Requirement: Image d'équipement
Le système SHALL accepter une image par équipement dont le contenu réel est vérifié (signature binaire) et dont la taille est bornée, et SHALL la servir par une URL stable.

#### Scenario: Fichier non image
- **WHEN** le fichier téléversé n'a pas la signature d'une image autorisée
- **THEN** l'API le refuse

### Requirement: Mise à jour de statut par lot
Le système SHALL permettre de modifier le statut de plusieurs équipements en une seule requête et SHALL rapporter pour chacun le succès ou la cause du refus.

#### Scenario: Lot partiellement refusé
- **WHEN** un lot contient un identifiant inexistant
- **THEN** la réponse détaille le refus de cet équipement et le sort des autres

### Requirement: Suppression d'un équipement
Le système SHALL refuser la suppression d'un équipement ayant une affectation active.

#### Scenario: Équipement affecté
- **WHEN** on supprime un équipement actuellement affecté
- **THEN** l'API refuse en indiquant l'affectation active

### Requirement: Catégories
Le système SHALL permettre à un administrateur de gérer des catégories dont le nom est unique sans tenir compte de la casse ni des espaces de bord, SHALL renvoyer le nombre d'équipements de chaque catégorie en liste, et SHALL refuser la suppression d'une catégorie qui contient des équipements.

#### Scenario: Catégorie utilisée
- **WHEN** on supprime une catégorie référencée par un équipement
- **THEN** l'API refuse avec un code de conflit (409) indiquant le nombre d'équipements

#### Scenario: Nom en doublon sans tenir compte de la casse
- **WHEN** on crée « LAPTOP » alors que « Laptop » existe
- **THEN** l'API refuse avec un code de conflit

#### Scenario: Catégorie introuvable
- **WHEN** on lit, modifie ou supprime une catégorie inexistante
- **THEN** l'API répond 404

### Requirement: Fournisseurs
Le système SHALL permettre de gérer des fournisseurs au nom unique, avec des informations de contact, et SHALL refuser la suppression d'un fournisseur référencé par un équipement.

#### Scenario: Fournisseur utilisé
- **WHEN** on supprime un fournisseur référencé par un équipement
- **THEN** l'API refuse avec un code de conflit
