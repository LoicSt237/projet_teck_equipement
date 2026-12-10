# Spec Delta

## Purpose
Permet de filtrer la liste des équipements sur leur date d'ajout au parc, côté API et côté écran.

## ADDED Requirements

### Requirement: Paramètres de période sur la liste des équipements
`GET /equipments` SHALL accepter les paramètres optionnels `createdFrom` et `createdTo` (dates `AAAA-MM-JJ`). Le résultat SHALL contenir les équipements dont la date d'ajout est comprise entre le début de `createdFrom` et la fin de `createdTo`, bornes incluses, et le total de pagination SHALL refléter ce filtre. Une date invalide, ou une fin antérieure au début, SHALL produire une erreur 400 `VALIDATION_ERROR` avec le détail du champ.

#### Scenario: Période valide
- **WHEN** la liste est demandée avec `createdFrom=2026-01-01&createdTo=2026-03-31`
- **THEN** seuls les équipements ajoutés dans cette période sont renvoyés et `meta.total` les compte

#### Scenario: Borne seule
- **WHEN** seul `createdFrom` est fourni
- **THEN** tous les équipements ajoutés à partir de cette date sont renvoyés

#### Scenario: Fin avant début
- **WHEN** `createdTo` précède `createdFrom`
- **THEN** l'API répond 400 `VALIDATION_ERROR`

#### Scenario: Combinaison avec les autres filtres
- **WHEN** la période est combinée avec la recherche et le statut
- **THEN** seuls les équipements satisfaisant tous les critères sont renvoyés

### Requirement: Filtre de période branché sur l'API
En mode `api`, les champs « Ajouté du » et « Ajouté au » du parc d'équipements SHALL envoyer `createdFrom` et `createdTo` à l'API au lieu de filtrer côté client.

#### Scenario: Période choisie à l'écran
- **WHEN** l'utilisateur choisit une période dans le parc d'équipements
- **THEN** la requête contient `createdFrom` et `createdTo` et la liste affiche la réponse de l'API
