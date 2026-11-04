## ADDED Requirements

### Requirement: Couverture des écrans de référence
Le système SHALL fournir une version refaite de chacune des maquettes de référence : connexion, inscription, tableau de bord, parc d'équipements, détail d'un équipement, nouvel équipement, affectations, maintenance et réparations, inventaires et stocks, départements, nouveau département, utilisateurs, nouvel utilisateur, rapports et analyses, audit et journaux, paramètres de sécurité, préférences système. Chaque écran SHALL être accessible par une adresse propre et depuis la navigation.

#### Scenario: Navigation vers un écran
- **WHEN** l'utilisateur choisit « Équipements » dans la navigation
- **THEN** l'écran du parc d'équipements s'affiche à son adresse propre et l'entrée de navigation correspondante est marquée comme active

#### Scenario: Adresse inconnue
- **WHEN** l'utilisateur ouvre une adresse qui ne correspond à aucun écran
- **THEN** un écran « page introuvable » cohérent avec le design system s'affiche avec un lien de retour

### Requirement: Données fictives uniquement
Les écrans SHALL fonctionner uniquement avec des données fictives locales et MUST NOT émettre de requête réseau vers une API. Les données fictives SHALL couvrir les cas courants (liste remplie) et les cas limites (liste vide, très long texte, nombreux éléments).

#### Scenario: Ouverture hors ligne
- **WHEN** l'application est ouverte sans connexion réseau à un backend
- **THEN** tous les écrans s'affichent avec leurs données fictives

### Requirement: États d'écran complets
Chaque écran qui présente des données SHALL définir un état de chargement (squelette), un état vide avec une action proposée, un état d'erreur avec possibilité de réessayer, et l'état nominal. Ces états SHALL pouvoir être consultés depuis le catalogue ou par un paramètre d'aperçu.

#### Scenario: Liste d'équipements vide
- **WHEN** la liste d'équipements ne contient aucun élément
- **THEN** l'écran affiche un message explicatif et un bouton pour créer un équipement

#### Scenario: Erreur de chargement
- **WHEN** le chargement simulé d'un écran échoue
- **THEN** un message d'erreur clair et un bouton « Réessayer » sont affichés

### Requirement: Responsive mobile, tablette et bureau
Chaque écran SHALL être utilisable sans défilement horizontal de la page à partir de 360 px de largeur, et s'adapter aux trois gabarits mobile, tablette et bureau. Sur mobile, la barre latérale SHALL être remplacée par une navigation basse ou un tiroir, les tableaux larges SHALL être présentés sous forme de cartes ou défiler dans leur propre conteneur, et les cibles tactiles SHALL mesurer au moins 44 × 44 px.

#### Scenario: Liste d'équipements sur téléphone
- **WHEN** le parc d'équipements est affiché sur une fenêtre de 375 px de large
- **THEN** chaque équipement est présenté sous forme de carte lisible, sans défilement horizontal de la page

#### Scenario: Navigation sur téléphone
- **WHEN** l'application est affichée sur une fenêtre de 375 px de large
- **THEN** les destinations principales sont accessibles par une navigation basse ou un tiroir, et non par la barre latérale du bureau

### Requirement: Animations des écrans
Les écrans SHALL appliquer les animations du design system pour la transition entre pages, l'entrée progressive des cartes et lignes de tableau, l'ouverture des modales et tiroirs, et l'apparition des notifications. Les animations MUST NOT retarder l'accès au contenu ni empêcher l'interaction pendant qu'elles jouent.

#### Scenario: Changement de page
- **WHEN** l'utilisateur passe d'un écran à un autre
- **THEN** le nouvel écran apparaît avec une courte transition et reste immédiatement utilisable

### Requirement: Formulaires de création
Les écrans de création (équipement, département, utilisateur, inscription) SHALL présenter pour chaque champ une étiquette, une aide éventuelle, la validation en ligne et les états d'erreur du design system, et SHALL empêcher la soumission tant que les champs obligatoires sont invalides.

#### Scenario: Champ obligatoire vide
- **WHEN** l'utilisateur tente d'envoyer le formulaire de nouvel équipement avec le nom vide
- **THEN** le champ affiche une erreur textuelle, le focus est placé sur ce champ et aucun envoi n'a lieu

### Requirement: Cohérence entre thèmes
Chaque écran SHALL être lisible et complet dans le thème clair comme dans le thème sombre, y compris les graphiques, les images et les états vides, sans texte illisible ni élément invisible.

#### Scenario: Graphique du tableau de bord en thème clair
- **WHEN** le tableau de bord est affiché en thème clair
- **THEN** les séries du graphique, ses axes et sa légende restent distinguables et respectent les contrastes requis

### Requirement: Signalement des écrans sans équivalent backend
Les écrans dont la fonction n'a pas de module correspondant dans l'API actuelle (maintenance et réparations, rapports et analyses, stocks) SHALL être identifiés comme tels dans la documentation du frontend, afin que le recodage ultérieur sache qu'ils exigent une décision.

#### Scenario: Consulter la liste des écrans non supportés
- **WHEN** un développeur consulte la documentation des écrans
- **THEN** il voit pour chaque écran s'il est couvert par l'API actuelle, partiellement couvert ou sans équivalent
