# Spec Delta

## Purpose

Fournit au tableau de bord les indicateurs clés du parc d'équipements, toujours cohérents avec l'état réel des données.

## ADDED Requirements

### Requirement: Indicateurs du parc
Le système SHALL fournir, pour tout utilisateur connecté, les indicateurs suivants : nombre total d'équipements, répartition par statut, répartition par catégorie, nombre d'équipements disponibles par catégorie, nombre d'affectations actives et répartition des affectations actives par type de bénéficiaire.

#### Scenario: Affichage du tableau de bord
- **WHEN** le frontend demande les indicateurs
- **THEN** la réponse contient chacun de ces indicateurs avec ses libellés lisibles

#### Scenario: Base vide
- **WHEN** aucun équipement n'existe
- **THEN** les totaux valent zéro et les répartitions sont vides, sans erreur

### Requirement: Cohérence immédiate
Les indicateurs SHALL refléter l'état courant des données à chaque lecture : toute création, suppression ou changement de statut d'équipement et toute affectation ou retour est visible dans la lecture suivante, sans reconstruction manuelle.

#### Scenario: Après une affectation
- **WHEN** un équipement disponible est affecté puis les indicateurs sont relus
- **THEN** le nombre d'affectations actives augmente de un et les disponibles de sa catégorie diminuent de un

#### Scenario: Après un retour
- **WHEN** un équipement affecté est retourné en bon état puis les indicateurs sont relus
- **THEN** le nombre d'affectations actives diminue de un

### Requirement: Aucune route de reconstruction
Le système SHALL NOT exposer de route de reconstruction des indicateurs, ceux-ci n'étant pas stockés séparément.

#### Scenario: Ancienne route de reconstruction
- **WHEN** un client appelle l'ancienne route de reconstruction
- **THEN** l'API répond 404
