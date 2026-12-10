# screen-mockups Specification

## Purpose
TBD - created by archiving change frontend-design-system-maquettes. Update Purpose after archive.

## Requirements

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

### Requirement: Tri et période de la liste d'équipements
La liste des équipements SHALL permettre de trier par date d'ajout au parc, du plus récent au plus ancien et inversement, en plus des autres tris. Elle SHALL aussi permettre de restreindre les résultats à une période choisie par deux dates (« du » et « au ») saisies avec un calendrier. La période SHALL se combiner avec la recherche et les autres filtres, être conservée dans l'adresse avec eux, et pouvoir être effacée. Une période dont la fin précède le début SHALL être signalée par un message textuel et MUST NOT lancer de recherche.

#### Scenario: Tri du plus ancien au plus récent
- **WHEN** l'utilisateur choisit le tri « Plus anciens »
- **THEN** les équipements s'affichent du plus anciennement ajouté au plus récemment ajouté, et le choix reste actif après rechargement de la page

#### Scenario: Filtrer par période
- **WHEN** l'utilisateur choisit une date de début et une date de fin dans le calendrier
- **THEN** seuls les équipements ajoutés pendant cette période (bornes comprises) sont listés, le nombre de résultats est mis à jour et les autres filtres restent appliqués

#### Scenario: Période incohérente
- **WHEN** l'utilisateur choisit une date de fin antérieure à la date de début
- **THEN** un message explique le problème, le focus reste sur le champ concerné et la liste n'est pas modifiée

#### Scenario: Aucun équipement sur la période
- **WHEN** aucune fiche n'a été ajoutée pendant la période choisie
- **THEN** l'état vide « Aucun résultat » s'affiche avec une action pour effacer les filtres

### Requirement: Actions par ligne de la liste d'équipements
Chaque équipement de la liste SHALL proposer une colonne « Actions » avec trois boutons à icône : voir le détail, modifier, supprimer. Chaque bouton SHALL avoir un nom accessible qui cite l'équipement concerné et une info-bulle, et SHALL mesurer au moins 44 × 44 px sur mobile, où les boutons figurent dans la carte de l'équipement. La suppression SHALL demander une confirmation et suivre les règles de l'API : refusée avec une explication si l'équipement est affecté, présentée comme un retrait du parc s'il a un historique d'affectations.

#### Scenario: Voir le détail depuis la liste
- **WHEN** l'utilisateur active le bouton « Voir le détail » d'un équipement
- **THEN** la fiche de cet équipement s'ouvre

#### Scenario: Modifier depuis la liste
- **WHEN** l'utilisateur active le bouton « Modifier » d'un équipement
- **THEN** le formulaire de modification de cet équipement s'ouvre, prérempli

#### Scenario: Supprimer un équipement libre
- **WHEN** l'utilisateur active le bouton « Supprimer » d'un équipement sans affectation ni historique
- **THEN** une confirmation nomme l'équipement, le focus est placé sur « Annuler », et la suppression n'a lieu qu'après confirmation

#### Scenario: Supprimer un équipement affecté
- **WHEN** l'utilisateur active le bouton « Supprimer » d'un équipement actuellement affecté
- **THEN** un message indique qu'il faut d'abord le retourner et aucune suppression n'est proposée

### Requirement: Pied de page de l'application
La coque de l'application SHALL afficher un pied de page sous le contenu de chaque écran, sur les trois gabarits (mobile, tablette, bureau) et dans les deux thèmes. Il SHALL contenir le nom du produit, la mention de droits de l'année et le numéro de version, sans lien vers une page inexistante. Il MUST NOT masquer le contenu ni la navigation basse du mobile, MUST NOT provoquer de défilement horizontal, et SHALL rester en bas de la fenêtre lorsque le contenu est court.

#### Scenario: Écran au contenu court
- **WHEN** un écran dont le contenu est plus court que la fenêtre est affiché sur un grand écran
- **THEN** le pied de page apparaît en bas de la fenêtre et non juste sous le contenu

#### Scenario: Pied de page sur téléphone
- **WHEN** un écran est affiché sur une fenêtre de 375 px de large
- **THEN** le pied de page est lisible, entièrement visible en bas de page au-dessus de la navigation basse, sans défilement horizontal

#### Scenario: Pied de page dans les deux thèmes
- **WHEN** l'utilisateur bascule entre le thème clair et le thème sombre
- **THEN** le pied de page reste lisible et respecte les contrastes requis

### Requirement: Signalement des écrans sans équivalent backend
Les écrans dont la fonction n'a pas de module correspondant dans l'API actuelle (maintenance et réparations, rapports et analyses, stocks) SHALL être identifiés comme tels dans la documentation du frontend, afin que le recodage ultérieur sache qu'ils exigent une décision.

#### Scenario: Consulter la liste des écrans non supportés
- **WHEN** un développeur consulte la documentation des écrans
- **THEN** il voit pour chaque écran s'il est couvert par l'API actuelle, partiellement couvert ou sans équivalent
