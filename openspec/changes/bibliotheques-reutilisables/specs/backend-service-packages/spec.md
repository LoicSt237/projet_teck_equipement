# Spec Delta

## Purpose

Met à disposition, sous forme de paquets indépendants, le socle technique réutilisable d'une API Express : erreurs, validation, authentification, autorisation, audit, fichiers et protections HTTP.

## ADDED Requirements

### Requirement: Paquets indépendants et ciblés
Le socle backend SHALL être découpé en paquets distincts : erreurs, validation, authentification, autorisation, audit, fichiers téléversés et sécurité HTTP. Un projet SHALL pouvoir n'en installer qu'un sans embarquer les autres, sauf dépendance déclarée.

#### Scenario: Installation d'un seul paquet
- **WHEN** un projet installe uniquement le paquet d'erreurs
- **THEN** il fonctionne sans installer les paquets d'authentification ni de fichiers

### Requirement: Aucune dépendance à un projet
Aucun paquet ne SHALL importer de code d'un projet applicatif, ni connaître son schéma de base de données, ses rôles, ses routes ou ses messages métier.

#### Scenario: Rôles propres au projet
- **WHEN** un projet définit ses propres rôles et permissions
- **THEN** le paquet d'autorisation les applique sans modification de son code

### Requirement: Extraction depuis un code éprouvé
Un paquet SHALL n'être extrait que d'un code déjà utilisé et testé dans le nouveau projet, et ses tests SHALL migrer avec lui. Le projet consommateur SHALL ensuite utiliser le paquet publié et SHALL en retirer sa copie interne.

#### Scenario: Après extraction
- **WHEN** le paquet d'erreurs est publié et adopté
- **THEN** le projet n'a plus de copie interne et ses tests passent

### Requirement: Gestion d'erreurs uniforme
Le paquet d'erreurs SHALL fournir une erreur applicative portant un code, un statut et des détails, un gestionnaire Express produisant la réponse `{ success: false, error: { code, message } }` et masquant les erreurs inattendues derrière un message générique.

#### Scenario: Erreur inattendue
- **WHEN** une exception non prévue traverse le gestionnaire
- **THEN** le client reçoit 500 avec un message générique et le détail n'est pas exposé

### Requirement: Validation des entrées
Le paquet de validation SHALL fournir un middleware validant corps, paramètres et query par un schéma, des utilitaires de pagination bornée et des helpers de réponse uniforme.

#### Scenario: Corps invalide
- **WHEN** une requête ne respecte pas le schéma
- **THEN** le middleware répond 400 avec les champs en cause

### Requirement: Authentification
Le paquet d'authentification SHALL fournir la signature et la vérification de jetons d'accès, le hachage de mots de passe et un middleware d'authentification. Il SHALL exiger un secret fourni par le projet et SHALL refuser de fonctionner sans, sans valeur de repli.

#### Scenario: Secret absent
- **WHEN** le paquet est initialisé sans secret
- **THEN** l'initialisation échoue avec un message explicite

### Requirement: Autorisation par rôles
Le paquet d'autorisation SHALL permettre au projet de déclarer une table de permissions action-rôles, fournir un middleware `authorize(action)` répondant 401 sans identité et 403 sans droit, une règle « propriétaire ou administrateur », et un inspecteur de routes détectant toute route non publique dépourvue de garde.

#### Scenario: Route sans garde
- **WHEN** l'inspecteur parcourt une application contenant une route protégée sans garde
- **THEN** il la signale comme manquante

### Requirement: Audit tolérant à l'échec
Le paquet d'audit SHALL fournir une interface d'enregistrement d'actions que le projet branche sur son stockage, et SHALL garantir qu'un échec d'écriture est journalisé sans faire échouer l'opération appelante.

#### Scenario: Stockage indisponible
- **WHEN** l'écriture d'une entrée échoue
- **THEN** l'opération métier appelante réussit et l'échec est journalisé

### Requirement: Stockage de fichiers
Le paquet de fichiers SHALL fournir une interface de stockage avec des implémentations disque local et objet compatible S3, la vérification du contenu réel d'une image par sa signature binaire et une borne de taille.

#### Scenario: Faux fichier image
- **WHEN** un fichier déclaré image n'en a pas la signature
- **THEN** il est refusé avant tout stockage

### Requirement: Protections HTTP
Le paquet de sécurité HTTP SHALL fournir la configuration des en-têtes de sécurité, du CORS à partir d'origines explicites, des limiteurs de débit paramétrables, de la prise en compte du proxy et d'un endpoint de santé sondant une dépendance fournie par le projet.

#### Scenario: Origine non autorisée
- **WHEN** une requête arrive d'une origine absente de la liste configurée
- **THEN** aucune autorisation CORS n'est renvoyée pour cette origine

### Requirement: Documentation et exemple d'usage
Chaque paquet SHALL avoir un README décrivant son installation, son API publique et un exemple minimal d'utilisation dans une application Express, vérifié par un test.

#### Scenario: Exemple du README
- **WHEN** l'exemple minimal d'un paquet est exécuté en test
- **THEN** il fonctionne tel que documenté
