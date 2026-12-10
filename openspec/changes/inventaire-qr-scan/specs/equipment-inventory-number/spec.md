# Spec Delta

## Purpose
Donne à chaque équipement un numéro d'inventaire lisible, unique et stable, utilisable sur une étiquette, à l'oral et dans une recherche.

## ADDED Requirements

### Requirement: Attribution automatique du numéro d'inventaire
Tout équipement SHALL avoir un numéro d'inventaire de la forme `INV-` suivi d'au moins quatre chiffres (`INV-0042`), attribué par le serveur à la création (y compris par import), unique, croissant et jamais réutilisé, même après suppression de l'équipement. Le numéro MUST NOT être modifiable par l'API. La migration SHALL numéroter les équipements existants par ordre de création.

#### Scenario: Création d'un équipement
- **WHEN** un équipement est créé, par l'API ou par import
- **THEN** il reçoit le numéro suivant de la séquence et la réponse contient `inventoryNumber`

#### Scenario: Créations simultanées
- **WHEN** deux équipements sont créés en même temps
- **THEN** leurs numéros sont distincts, sans trou ni doublon

#### Scenario: Suppression puis création
- **WHEN** l'équipement `INV-0042` est supprimé puis un autre est créé
- **THEN** le nouvel équipement ne reçoit pas `INV-0042`

#### Scenario: Tentative de modification
- **WHEN** un client envoie `inventoryNumber` dans une création ou une modification
- **THEN** la valeur est ignorée et le numéro attribué reste inchangé

### Requirement: Recherche par numéro d'inventaire
L'API SHALL permettre de retrouver un équipement par son numéro d'inventaire (`GET /equipments/by-inventory-number/:number`, insensible à la casse, avec ou sans zéros de tête) pour les rôles pouvant lire les équipements, et la recherche textuelle de la liste SHALL inclure ce numéro. Le numéro SHALL apparaître dans les listes, la fiche, l'export et la fiche publique.

#### Scenario: Numéro connu
- **WHEN** un utilisateur autorisé demande `inv-42`
- **THEN** l'API renvoie l'équipement `INV-0042`

#### Scenario: Numéro inconnu ou mal formé
- **WHEN** le numéro n'existe pas ou n'a pas la forme attendue
- **THEN** l'API répond 404 `EQUIPMENT_NOT_FOUND` sans autre détail

#### Scenario: Recherche dans la liste
- **WHEN** la liste est filtrée avec le texte `0042`
- **THEN** l'équipement `INV-0042` fait partie des résultats
