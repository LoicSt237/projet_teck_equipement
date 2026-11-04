# Spec Delta

## Purpose

Définit qui peut faire quoi : une matrice rôles/actions unique, appliquée côté serveur sur chaque route protégée, indépendamment de ce que l'interface affiche ou masque.

## ADDED Requirements

### Requirement: Rôles du système
Le système SHALL reconnaître exactement quatre rôles : `ADMIN`, `RESPONSABLE`, `AUDITEUR` et `EMPLOYE`. Un utilisateur a un seul rôle, déterminé uniquement côté serveur.

#### Scenario: Rôle inconnu
- **WHEN** une requête de création ou de modification fournit un rôle hors de cette liste
- **THEN** l'API répond 400 `VALIDATION_ERROR`

### Requirement: Contrôle du rôle côté serveur
Le système SHALL vérifier le rôle de l'appelant sur chaque route protégée et SHALL répondre 403 si ce rôle n'est pas autorisé, même si l'appelant contourne l'interface. Les trois exigences suivantes fixent les droits par domaine.

#### Scenario: Employé qui tente d'écrire
- **WHEN** un utilisateur `EMPLOYE` appelle la création d'un équipement
- **THEN** l'API répond 403

### Requirement: Droits sur les utilisateurs et l'organisation
La lecture de la liste des utilisateurs SHALL être réservée à `ADMIN` et `RESPONSABLE`. Créer, changer le rôle, désactiver, réactiver et supprimer un utilisateur, ainsi que créer, modifier et supprimer un département ou un poste, SHALL être réservés à `ADMIN`. Les départements et les postes sont lisibles par tout utilisateur connecté.

#### Scenario: Responsable qui lit les utilisateurs
- **WHEN** un `RESPONSABLE` demande la liste des utilisateurs
- **THEN** l'API répond 200

#### Scenario: Responsable qui crée un département
- **WHEN** un `RESPONSABLE` crée un département
- **THEN** l'API répond 403

### Requirement: Droits sur le parc et les affectations
Équipements, fournisseurs, affectations, transferts, retours, import et export d'équipements SHALL être modifiables par `ADMIN` et `RESPONSABLE` seulement ; les catégories (y compris leur import) par `ADMIN` seulement. Équipements, fournisseurs, catégories et affectations sont lisibles par tout utilisateur connecté.

#### Scenario: Auditeur qui tente d'affecter
- **WHEN** un utilisateur `AUDITEUR` crée une affectation
- **THEN** l'API répond 403

#### Scenario: Responsable qui crée une catégorie
- **WHEN** un `RESPONSABLE` crée une catégorie
- **THEN** l'API répond 403

### Requirement: Droits sur inventaires, tableau de bord et audit
Créer une campagne d'inventaire et y pointer des équipements SHALL être autorisé à `ADMIN`, `RESPONSABLE` et `AUDITEUR` ; la clôturer à `ADMIN` et `RESPONSABLE`. Les inventaires et le journal d'audit sont lisibles par ces trois rôles ; le tableau de bord par tout utilisateur connecté.

#### Scenario: Auditeur en lecture
- **WHEN** un utilisateur `AUDITEUR` consulte le journal d'audit
- **THEN** l'API répond 200

#### Scenario: Employé et inventaire
- **WHEN** un utilisateur `EMPLOYE` liste les inventaires
- **THEN** l'API répond 403

### Requirement: Distinction 401 et 403
Le système SHALL répondre 401 lorsque l'appelant n'est pas authentifié et 403 lorsqu'il est authentifié mais non autorisé.

#### Scenario: Sans jeton puis sans droit
- **WHEN** un appel sans jeton puis un appel d'un employé visent la même route d'écriture
- **THEN** le premier reçoit 401 et le second reçoit 403

### Requirement: Règle propriétaire ou administrateur
Pour les ressources personnelles (profil, avatar), le système SHALL autoriser l'accès au propriétaire de la ressource ou à un administrateur, et lui seul.

#### Scenario: Accès au profil d'un tiers
- **WHEN** un utilisateur non administrateur accède en modification au profil d'un autre
- **THEN** l'API répond 403

### Requirement: Routes publiques explicites
Seules les routes déclarées publiques (inscription, connexion, rafraîchissement, déconnexion, fiche publique d'équipement, santé) SHALL être accessibles sans jeton.

#### Scenario: Route d'audit sans jeton
- **WHEN** un client sans jeton appelle le journal d'audit
- **THEN** l'API répond 401

### Requirement: Journal d'audit non falsifiable depuis l'extérieur
Aucune route HTTP ne SHALL permettre d'écrire directement dans le journal d'audit : l'écriture est réservée au code interne de l'application.

#### Scenario: Tentative d'écriture
- **WHEN** un client appelle `POST /audit-logs`
- **THEN** l'API répond 404 (la route n'existe pas)
