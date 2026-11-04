# Spec Delta

## Purpose

Expose une fiche d'équipement en lecture seule, sans connexion, destinée au scan d'un QR code collé sur l'équipement, en n'y publiant que les informations non sensibles.

## ADDED Requirements

### Requirement: Fiche publique sans connexion
Le système SHALL fournir `GET /public/equipments/:id` sans jeton d'accès, renvoyant la fiche d'identification de l'équipement.

#### Scenario: Scan d'un QR code
- **WHEN** un visiteur non connecté appelle la fiche d'un équipement existant
- **THEN** il reçoit 200 avec la fiche

### Requirement: Champs exposés
La fiche publique SHALL contenir uniquement : nom, catégorie, marque, modèle, numéro de série, code-barres, statut, état de fonctionnement, emplacement, image, dates de mise en service et de mise hors service, fin de garantie, et le bénéficiaire actuel (type et nom).

#### Scenario: Équipement affecté
- **WHEN** l'équipement a une affectation active
- **THEN** la fiche indique le type et le nom du bénéficiaire

#### Scenario: Équipement non affecté
- **WHEN** l'équipement n'a pas d'affectation active
- **THEN** le bénéficiaire est nul

### Requirement: Champs masqués
La fiche publique SHALL NOT exposer le prix d'achat, la date d'achat, le fournisseur, les notes internes ni les identifiants d'affectation, et ne doit jamais inclure un champ ajouté plus tard à l'équipement sans décision explicite.

#### Scenario: Données sensibles absentes
- **WHEN** la fiche d'un équipement ayant un prix et des notes est lue
- **THEN** la réponse ne contient ni prix, ni notes, ni fournisseur

### Requirement: Réponse indistincte pour un identifiant inconnu
Le système SHALL répondre de façon identique (404 et même message) pour un identifiant inexistant et pour un identifiant mal formé.

#### Scenario: Identifiant mal formé
- **WHEN** l'identifiant n'est pas un UUID
- **THEN** la réponse est la même que pour un UUID inconnu

### Requirement: Limitation de débit propre
La fiche publique SHALL être soumise à une limite de débit dédiée, plus stricte que celle des routes authentifiées.

#### Scenario: Rafale de requêtes
- **WHEN** une même IP dépasse la limite de la fiche publique
- **THEN** l'API répond 429
