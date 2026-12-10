# Spec Delta

## Purpose
Prépare et analyse les inventaires physiques : campagne par service, distinction entre équipements vérifiés, déplacés et introuvables, et repérage des équipements « fantômes ».

## ADDED Requirements

### Requirement: Campagne d'inventaire par service
L'API SHALL permettre de créer une campagne pour un département (`departmentId` à la création) : tous les équipements actuellement affectés à ce département, à l'un de ses postes ou à l'un de ses utilisateurs y sont ajoutés en une seule transaction, et le département est mémorisé sur la campagne. Un département inexistant SHALL être refusé (404). Une campagne pour un département sans équipement affecté SHALL être créée vide, avec un message explicite dans la réponse.

#### Scenario: Création par service
- **WHEN** un responsable crée une campagne pour le département Finance qui compte 45 équipements affectés
- **THEN** la campagne contient 45 lignes non pointées et porte le département

#### Scenario: Département inconnu
- **WHEN** `departmentId` ne correspond à aucun département
- **THEN** l'API répond 404 et aucune campagne n'est créée

#### Scenario: Service sans équipement
- **WHEN** aucun équipement n'est affecté au département
- **THEN** la campagne est créée sans ligne et la réponse l'indique

### Requirement: Résultat de pointage détaillé
Chaque ligne de campagne SHALL pouvoir être : non vérifiée, vérifiée (trouvée à l'endroit attendu), trouvée dans une autre localisation (avec la localisation constatée), ou introuvable. Le détail et la liste d'une campagne SHALL fournir les totaux par résultat. La clôture ne SHALL pas être bloquée par des lignes non vérifiées, qui comptent alors comme introuvables dans les totaux finaux.

#### Scenario: Totaux
- **WHEN** une campagne de 45 lignes compte 41 vérifiées, 2 dans une autre localisation et 2 non pointées
- **THEN** les totaux indiquent 41, 2 et 2 introuvables à la clôture

#### Scenario: Pointage avec localisation
- **WHEN** un pointage envoie `found: true` et une localisation constatée différente de celle de l'équipement
- **THEN** la ligne est marquée « autre localisation » et la localisation constatée est enregistrée

### Requirement: Équipements fantômes
L'API SHALL calculer, à chaque lecture, la liste des équipements « fantômes » : ceux déclarés introuvables (ligne de campagne clôturée non trouvée) lors des deux dernières campagnes clôturées qui les contenaient, ou affectés et jamais vérifiés depuis un délai configurable (6 mois par défaut). La liste SHALL être filtrable, accessible aux rôles pouvant lire les inventaires, et exposer pour chaque équipement le motif et la date du dernier pointage. Le tableau de bord SHALL afficher le nombre de fantômes avec un lien vers la liste.

#### Scenario: Introuvable deux fois
- **WHEN** un équipement n'a pas été trouvé dans ses deux dernières campagnes clôturées
- **THEN** il apparaît dans les fantômes avec le motif « introuvable lors des 2 derniers inventaires »

#### Scenario: Non vérifié depuis longtemps
- **WHEN** un équipement affecté n'a pas été pointé depuis plus de 6 mois
- **THEN** il apparaît avec le motif « non vérifié depuis N mois »

#### Scenario: Retrouvé
- **WHEN** un équipement fantôme est trouvé lors d'un nouveau pointage
- **THEN** il disparaît de la liste

#### Scenario: Rôle sans droit
- **WHEN** un employé demande la liste des fantômes
- **THEN** l'API répond 403
