# Spec Delta

## Purpose

Permet d'importer des équipements en masse depuis un fichier CSV ou Excel de type inventaire réel, avec aperçu et mapping de colonnes, d'importer une liste de catégories, et d'exporter les équipements.

## ADDED Requirements

### Requirement: Aperçu avant import
Le système SHALL fournir un aperçu de l'import d'un fichier sans rien enregistrer : colonnes détectées, ligne d'en-tête retenue, nombre de lignes ignorées, erreurs par ligne et équipements qui seraient créés.

#### Scenario: Aperçu sans effet
- **WHEN** un utilisateur autorisé demande l'aperçu d'un fichier valide
- **THEN** la réponse décrit ce qui serait créé et aucun équipement n'est enregistré

### Requirement: Mapping dynamique des colonnes
Le système SHALL associer les colonnes du fichier aux attributs d'un équipement par reconnaissance automatique des intitulés usuels (insensible à la casse et aux accents), avec la possibilité pour l'appelant de fournir ou corriger le mapping.

#### Scenario: Intitulé alternatif
- **WHEN** le fichier nomme la colonne « MONTANT » ou « DATE D'ACQUISITION »
- **THEN** elles alimentent respectivement le prix d'achat et la date d'achat

### Requirement: Détection de l'en-tête et lignes parasites
Le système SHALL chercher dans les premières lignes celle qui contient au moins deux colonnes connues et l'utiliser comme en-tête, ignorer les lignes au-dessus, ignorer sans erreur les lignes sans valeur significative (vides ou réduites à `()`), et arrêter la lecture à un bloc « LISTE DES VALEURS ».

#### Scenario: Fichier avec titre
- **WHEN** l'en-tête réel se trouve en ligne 5 sous un titre
- **THEN** l'import l'utilise et rapporte les lignes ignorées

### Requirement: Génération par quantité
Lorsqu'une ligne porte une quantité N, le système SHALL créer N équipements distincts, chacun portant le prix unitaire de la ligne, avec le statut `A_COMPLETER` lorsque des champs obligatoires, comme le numéro de série, manquent.

#### Scenario: Importation avec quantité
- **WHEN** une ligne a la quantité 10 et aucun numéro de série
- **THEN** dix équipements distincts sont créés avec le statut `A_COMPLETER`

### Requirement: Valeurs de repli et normalisation
Le système SHALL utiliser la catégorie comme nom lorsque ni nom, ni marque, ni modèle ne sont fournis, lire un montant suivi d'un marqueur de monnaie (`F`, `FCFA`, `XAF`, `CFA`) avec le point ou l'espace comme séparateur de milliers, retirer les parenthèses englobantes d'un code-barres, et réunir dans les notes le texte de plusieurs colonnes de commentaires.

#### Scenario: Montant en FCFA
- **WHEN** la cellule du montant vaut « 19.500 F »
- **THEN** le prix d'achat enregistré est 19 500

#### Scenario: Code-barres entre parenthèses
- **WHEN** la cellule du code-barres vaut « (Equ-Cli-001) »
- **THEN** le code enregistré est « Equ-Cli-001 »

### Requirement: État, dates et bénéficiaire à l'import
Le système SHALL lire l'état de fonctionnement, les dates de mise en service et de mise hors service, et la colonne « mis à la disposition de » ; il SHALL alors affecter l'équipement à l'utilisateur correspondant. Un nom ne correspondant à aucun ou à plusieurs utilisateurs n'empêche pas l'import : l'équipement est créé sans affectation et le rapport liste ce cas avec sa raison.

#### Scenario: Bénéficiaire reconnu
- **WHEN** la ligne désigne un utilisateur unique
- **THEN** l'équipement est créé puis affecté à cet utilisateur

#### Scenario: Bénéficiaire ambigu
- **WHEN** le nom correspond à deux utilisateurs
- **THEN** l'équipement est créé sans affectation et le rapport mentionne l'ambiguïté

### Requirement: Import tout ou rien
Le système SHALL refuser l'import entier si une ligne contient une erreur réelle (valeur invalide, doublon de numéro de série), en rapportant chaque erreur avec son numéro de ligne, et n'enregistrer aucun équipement dans ce cas.

#### Scenario: Une ligne invalide
- **WHEN** une ligne du fichier contient une date en texte libre non interprétable
- **THEN** aucun équipement n'est créé et la réponse indique la ligne et la cause

### Requirement: Rapport d'import
Le système SHALL renvoyer après import le nombre d'équipements créés, le nombre de lignes ignorées, la ligne d'en-tête détectée, le nombre d'équipements affectés et la liste des lignes non affectées avec leur raison.

#### Scenario: Rapport complet
- **WHEN** un import aboutit
- **THEN** la réponse contient ces compteurs

### Requirement: Import de catégories
Le système SHALL permettre à un administrateur d'importer un fichier de catégories (nom, description) : les catégories existantes (comparaison sans casse ni espaces de bord) sont laissées inchangées, les nouvelles sont créées, et un rapport distingue créées, déjà existantes, doublons du fichier et erreurs. Une ligne invalide refuse l'import.

#### Scenario: Catégorie déjà existante
- **WHEN** le fichier contient « laptop » et la catégorie « Laptop » existe
- **THEN** elle est comptée comme déjà existante et n'est pas modifiée

### Requirement: Exportation
Le système SHALL exporter la liste des équipements, avec leurs champs et leur bénéficiaire actuel, dans un fichier Excel ou CSV téléchargeable, en respectant les filtres appliqués.

#### Scenario: Export standard
- **WHEN** un utilisateur autorisé demande l'export
- **THEN** un fichier contenant les équipements et leurs métadonnées est renvoyé

### Requirement: Limites de téléversement
Le système SHALL borner la taille des fichiers d'import et refuser un format autre que CSV ou Excel.

#### Scenario: Format refusé
- **WHEN** un fichier PDF est soumis à l'import
- **THEN** l'API le refuse
