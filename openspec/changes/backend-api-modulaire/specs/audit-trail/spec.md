# Spec Delta

## Purpose

Conserve une trace fiable des actions sensibles réalisées dans l'application et la met à disposition des rôles habilités pour contrôle.

## ADDED Requirements

### Requirement: Enregistrement des actions sensibles
Le système SHALL consigner dans le journal d'audit chaque action sensible avec son type, l'entité visée, l'auteur, le module d'origine, la date et des métadonnées. Les actions sensibles sont définies par l'exigence suivante.

#### Scenario: Création d'équipement
- **WHEN** un utilisateur crée un équipement
- **THEN** une entrée d'audit `EQUIPMENT_CREATED` désigne l'équipement et l'auteur

#### Scenario: Échec de connexion
- **WHEN** une tentative de connexion échoue
- **THEN** une entrée d'audit est enregistrée sans contenir le mot de passe

### Requirement: Périmètre des actions sensibles
Le système SHALL considérer comme sensibles les connexions réussies et échouées, les inscriptions, la création, la modification et la suppression d'équipements, de catégories, d'utilisateurs, de départements et de postes, les changements de rôle et d'état des comptes, ainsi que les affectations, transferts et retours.

#### Scenario: Changement de rôle
- **WHEN** un administrateur change le rôle d'un utilisateur
- **THEN** une entrée d'audit désigne l'utilisateur, l'ancien et le nouveau rôle et l'auteur

### Requirement: L'échec d'audit ne bloque pas l'opération
Le système SHALL enregistrer l'audit sans faire échouer l'opération métier si l'écriture du journal échoue ; l'échec est consigné dans les journaux serveur.

#### Scenario: Journal indisponible
- **WHEN** l'écriture d'une entrée d'audit échoue pendant une création d'équipement
- **THEN** l'équipement est tout de même créé

### Requirement: Aucune donnée fictive
Le système SHALL NOT insérer d'entrées d'exemple dans le journal : un journal vide est renvoyé vide.

#### Scenario: Journal vide
- **WHEN** aucune action n'a encore été consignée
- **THEN** la liste renvoyée est vide

### Requirement: Consultation du journal
Le système SHALL permettre aux rôles `ADMIN`, `RESPONSABLE` et `AUDITEUR` de consulter le journal paginé, du plus récent au plus ancien, filtrable par texte, catégorie d'action et date, ainsi que de lire une entrée par identifiant, avec un résumé de compteurs.

#### Scenario: Filtre par date
- **WHEN** un auditeur filtre sur une date
- **THEN** seules les entrées de ce jour sont renvoyées

#### Scenario: Accès par un employé
- **WHEN** un utilisateur `EMPLOYE` consulte le journal
- **THEN** l'API répond 403

### Requirement: Journal immuable
Le système SHALL NOT proposer de modification ni de suppression des entrées d'audit par l'API.

#### Scenario: Tentative de suppression
- **WHEN** un client tente de supprimer une entrée d'audit
- **THEN** l'API répond 404 ou 405 car l'opération n'existe pas
