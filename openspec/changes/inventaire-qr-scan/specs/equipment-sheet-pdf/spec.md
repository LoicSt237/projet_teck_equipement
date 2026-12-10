# Spec Delta

## Purpose
Permet d'obtenir en PDF la fiche complète d'un ou de plusieurs équipements, avec toutes leurs informations, pour l'archivage ou l'impression.

## ADDED Requirements

### Requirement: PDF de la fiche d'un équipement
L'écran d'un équipement SHALL proposer « Télécharger la fiche en PDF » : un PDF A4, généré dans le navigateur, nommé d'après le numéro d'inventaire, qui reprend le numéro d'inventaire, le QR code, l'identité (nom, marque, modèle, numéro de série, code-barres), la catégorie, le fournisseur, l'achat (date, prix), la garantie, l'état, la localisation, les dates de mise en service et de retrait, les notes, le détenteur actuel et l'historique des affectations (début, fin, bénéficiaire, état au retour), ainsi que la date et l'auteur de l'édition. Une information absente SHALL apparaître comme « Non renseigné », jamais comme une zone vide.

#### Scenario: Fiche complète
- **WHEN** l'utilisateur télécharge la fiche d'un équipement affecté
- **THEN** le PDF contient toutes les rubriques ci-dessus, le détenteur actuel et l'historique

#### Scenario: Données absentes
- **WHEN** l'équipement n'a ni prix, ni garantie, ni photo
- **THEN** ces rubriques indiquent « Non renseigné » et la mise en page reste intacte

#### Scenario: Texte long
- **WHEN** les notes ou le nom sont très longs, ou l'historique compte beaucoup de lignes
- **THEN** le texte est renvoyé à la ligne sans déborder, et l'historique continue sur une page suivante avec son en-tête répété

### Requirement: PDF de plusieurs équipements
La liste des équipements SHALL permettre de générer, pour la sélection (jusqu'à 100 équipements), un seul PDF contenant une fiche par équipement, une fiche par page au minimum. Au-delà de la limite, l'écran SHALL l'indiquer avant de commencer. Pendant la génération, l'écran SHALL montrer la progression et rester utilisable, et la génération SHALL pouvoir être annulée.

#### Scenario: Sélection de 12 équipements
- **WHEN** l'utilisateur sélectionne 12 équipements et demande le PDF
- **THEN** un seul fichier est produit, avec 12 fiches complètes, chacune commençant sur une nouvelle page

#### Scenario: Sélection trop grande
- **WHEN** plus de 100 équipements sont sélectionnés
- **THEN** l'écran refuse avant toute génération et indique la limite

#### Scenario: Annulation
- **WHEN** l'utilisateur annule en cours de génération
- **THEN** aucun fichier n'est produit et l'écran redevient disponible

### Requirement: Droits et confidentialité du PDF
Le PDF SHALL être généré à partir des seules données que l'utilisateur connecté peut lire par l'API ; il MUST NOT être produit pour un visiteur sans connexion. Aucune donnée n'est envoyée à un service tiers.

#### Scenario: Visiteur
- **WHEN** un visiteur sans connexion ouvre la fiche publique
- **THEN** aucune action de PDF complet n'est proposée
