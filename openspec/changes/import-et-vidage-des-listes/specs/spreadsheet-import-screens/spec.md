# Spec Delta

## Purpose
Permet d'importer des équipements et des catégories depuis un fichier CSV ou Excel, avec contrôle du fichier, aperçu et correspondance des colonnes avant toute écriture.

## ADDED Requirements

### Requirement: Import des équipements avec aperçu
L'écran Équipements SHALL proposer, aux rôles qui peuvent importer, un bouton « Importer » ouvrant un dialogue en trois étapes : choix du fichier (glisser-déposer ou sélection, `.csv` ou `.xlsx`, 5 Mo au plus, contrôlés avant tout envoi), correspondance des colonnes (aperçu fourni par `POST /equipments/import/preview` : en-têtes reconnus, colonnes non reconnues à associer, doublons de champ refusés, nombre de lignes à créer et incomplètes, erreurs par ligne, échantillon), puis résultat de `POST /equipments/import` (équipements créés, lignes en erreur). L'import MUST être tout ou rien côté API : en cas d'erreur de lignes, rien n'est créé et les lignes fautives sont listées.

#### Scenario: Fichier invalide
- **WHEN** l'utilisateur choisit un fichier d'un autre format ou de plus de 5 Mo
- **THEN** le dialogue refuse le fichier avec un message clair, sans appel réseau

#### Scenario: Aperçu puis import
- **WHEN** l'utilisateur choisit un fichier valide, ajuste la correspondance des colonnes puis confirme
- **THEN** le dialogue appelle l'aperçu avec la correspondance, puis l'import, affiche le nombre d'équipements créés et la liste du parc est relue

#### Scenario: Lignes en erreur
- **WHEN** l'API refuse l'import à cause de lignes invalides
- **THEN** le dialogue liste chaque ligne en erreur avec son motif, aucun équipement n'est créé et l'utilisateur peut corriger son fichier et recommencer

#### Scenario: Rôle sans droit d'import
- **WHEN** un rôle sans le droit d'import ouvre l'écran
- **THEN** le bouton « Importer » n'est pas affiché

### Requirement: Import des catégories
L'écran Catégories SHALL proposer un dialogue d'import (fichier `.csv` ou `.xlsx`, mêmes contrôles de fichier) branché sur `POST /categories/import`, qui affiche le rapport : catégories créées et catégories déjà existantes laissées inchangées.

#### Scenario: Import réussi
- **WHEN** l'administrateur importe un fichier de catégories valide
- **THEN** le rapport indique les catégories créées et ignorées, et la liste est relue

#### Scenario: Fichier refusé par l'API
- **WHEN** l'API répond 400 pour un fichier illisible ou sans colonne de nom
- **THEN** le message de l'API est affiché dans le dialogue et rien n'est créé

### Requirement: Import en mode mock
En mode `mock`, les dialogues d'import SHALL fonctionner avec un aperçu et un résultat simulés, marqués « (simulation) », sans appel réseau.

#### Scenario: Simulation
- **WHEN** l'utilisateur importe un fichier en mode `mock`
- **THEN** le résultat porte la mention « (simulation) » et aucune donnée n'est modifiée
