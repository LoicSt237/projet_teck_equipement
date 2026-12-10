# Spec Delta

## Purpose
Permet de créer, afficher et imprimer le QR code d'un équipement, et d'ouvrir sa fiche en le scannant, avec ou sans compte.

## ADDED Requirements

### Requirement: QR code de l'équipement
Le frontend SHALL générer, sans appel au serveur, le QR code d'un équipement : il encode l'adresse de sa fiche (`<origine du site>/e/<identifiant>`) et rien d'autre (aucune donnée personnelle ni secret). L'écran de l'équipement SHALL afficher ce QR code avec le numéro d'inventaire en clair et proposer de le télécharger en image et de l'imprimer.

#### Scenario: Contenu du QR
- **WHEN** le QR code d'un équipement est lu par un lecteur quelconque
- **THEN** il donne l'adresse de la fiche de cet équipement et aucune autre information

#### Scenario: Téléchargement
- **WHEN** l'utilisateur demande le téléchargement
- **THEN** une image PNG nette du QR est enregistrée, nommée d'après le numéro d'inventaire

### Requirement: Page de la fiche ouverte par le QR
L'adresse `/e/<identifiant>` SHALL être une page accessible sans connexion qui affiche la fiche publique de l'API (nom, catégorie, marque, modèle, numéro de série, numéro d'inventaire, état, localisation, détenteur, garantie) sans aucun champ interne. Pour un utilisateur connecté, la page SHALL proposer en plus l'ouverture de la fiche complète. Un identifiant inconnu ou mal formé SHALL afficher un message unique « Fiche introuvable ».

#### Scenario: Visiteur sans compte
- **WHEN** un visiteur non connecté ouvre l'adresse du QR
- **THEN** il voit la fiche publique, sans prix d'achat ni historique

#### Scenario: Utilisateur connecté
- **WHEN** un utilisateur connecté ouvre la même adresse
- **THEN** il voit la fiche publique et un lien vers la fiche complète

#### Scenario: Identifiant inconnu
- **WHEN** l'identifiant n'existe pas ou est mal formé
- **THEN** la page affiche « Fiche introuvable » sans distinguer les deux cas

### Requirement: Étiquettes imprimables
Le frontend SHALL proposer une page d'étiquettes (`/etiquettes`) pour les rôles pouvant écrire des équipements : sélection d'un ou plusieurs équipements (depuis la liste ou par recherche), aperçu et impression d'une planche A4 d'étiquettes comportant le QR, le numéro d'inventaire en clair, le nom et la localisation (l'étiquette ne porte pas le détenteur ni le service, qui changent avec les affectations). La mise en page SHALL être propre à l'impression (aucun menu, pas de coupure d'étiquette entre deux pages).

#### Scenario: Plusieurs équipements
- **WHEN** l'utilisateur sélectionne 12 équipements et imprime
- **THEN** la planche contient 12 étiquettes complètes réparties sur des pages A4 sans étiquette coupée

#### Scenario: Rôle sans droit
- **WHEN** un employé ouvre `/etiquettes`
- **THEN** la page introuvable s'affiche
