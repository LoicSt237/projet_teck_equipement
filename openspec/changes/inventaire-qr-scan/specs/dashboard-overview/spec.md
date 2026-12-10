# Spec Delta

## Purpose
Donne au responsable une vue d'ensemble immédiate du parc : répartition des équipements, valeur et services qui en utilisent le plus.

## ADDED Requirements

### Requirement: Répartition des équipements par situation
`GET /dashboard/kpis` SHALL fournir le total d'équipements et leur répartition en groupes qui ne se chevauchent pas, évalués dans cet ordre de priorité : en maintenance (statut `IN_MAINTENANCE`), en panne (état non fonctionnel, parmi les équipements disponibles ou affectés ; un équipement à compléter reste compté à part), en stock (disponibles et fonctionnels), en service (affectés et fonctionnels), puis retirés et à compléter comptés à part. La somme des groupes SHALL toujours égaler le total. L'écran SHALL afficher le total en grand puis chaque groupe avec son nombre, son libellé et une icône ou un texte en plus de la couleur.

#### Scenario: Somme cohérente
- **WHEN** le parc compte 1 248 équipements
- **THEN** la somme de tous les groupes, retirés et à compléter compris, vaut 1 248

#### Scenario: Équipement en maintenance non fonctionnel
- **WHEN** un équipement est en maintenance et non fonctionnel
- **THEN** il est compté une seule fois, en maintenance

#### Scenario: Parc vide
- **WHEN** aucun équipement n'existe
- **THEN** tous les groupes valent 0 et l'écran affiche un état vide explicite

### Requirement: Valeur du parc
`GET /dashboard/kpis` SHALL fournir la valeur du parc : somme des prix d'achat des équipements non retirés, et le nombre d'équipements sans prix, exclus de la somme. L'écran SHALL afficher le montant en FCFA et indiquer, quand il y en a, « N équipements sans prix d'achat non comptés ». Cette valeur est une valeur d'achat, sans amortissement, et l'écran SHALL le préciser.

#### Scenario: Somme des prix
- **WHEN** le parc compte des équipements avec et sans prix
- **THEN** le montant est la somme des seuls prix renseignés et le nombre d'équipements sans prix est affiché

#### Scenario: Équipement retiré
- **WHEN** un équipement est retiré du parc
- **THEN** son prix n'est plus compté dans la valeur du parc

### Requirement: Services qui utilisent le plus d'équipements
`GET /dashboard/kpis` SHALL fournir les cinq départements qui détiennent le plus d'équipements, classés par nombre décroissant (puis par nom) : équipements actuellement affectés au département, à l'un de ses postes ou à l'un de ses utilisateurs, chaque équipement n'étant compté qu'une fois. L'écran SHALL afficher le classement avec les nombres et un lien vers le département.

#### Scenario: Classement
- **WHEN** Informatique détient 320 équipements, Finance 210 et RH 145
- **THEN** le classement les liste dans cet ordre avec ces nombres

#### Scenario: Moins de cinq services
- **WHEN** seuls deux départements détiennent des équipements
- **THEN** deux lignes s'affichent, sans ligne vide

#### Scenario: Aucune affectation à un service
- **WHEN** aucun équipement n'est rattaché à un département
- **THEN** le bloc indique qu'aucun service n'utilise encore d'équipement

### Requirement: Coût de maintenance du mois reporté
Le tableau de bord SHALL ne PAS afficher de coût de maintenance tant qu'aucun coût n'est enregistré par l'API ; aucun chiffre factice ni zéro trompeur ne doit apparaître. Le bloc est prévu avec la gestion de la maintenance (tranche suivante).

#### Scenario: Pas de donnée de coût
- **WHEN** le tableau de bord s'affiche
- **THEN** aucun montant de maintenance n'est présenté

### Requirement: Cohabitation avec les graphiques existants
Les nouveaux blocs SHALL s'ajouter aux indicateurs, histogrammes et répartitions existants sans les retirer, rester lisibles de 360 à 1280 px sans défilement horizontal, et respecter les droits : un rôle qui ne peut pas lire une donnée ne reçoit pas le bloc correspondant.

#### Scenario: Écran étroit
- **WHEN** le tableau de bord s'affiche à 360 px
- **THEN** les blocs s'empilent sans défilement horizontal ni texte tronqué

#### Scenario: Graphiques conservés
- **WHEN** l'utilisateur ouvre le tableau de bord
- **THEN** les graphiques déjà présents (statuts, catégories, affectations) sont toujours affichés
