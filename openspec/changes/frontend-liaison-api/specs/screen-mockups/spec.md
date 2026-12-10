# Spec Delta

## MODIFIED Requirements

### Requirement: Données fictives uniquement
Les écrans SHALL fonctionner avec des données fictives locales par défaut (mode `mock`) et MUST NOT émettre de requête réseau vers une API dans ce mode. Quand le mode `api` est activé explicitement, les écrans couverts par l'API SHALL lire l'API réelle et MUST NOT afficher de donnée fictive. Les données fictives SHALL couvrir les cas courants (liste remplie) et les cas limites (liste vide, très long texte, nombreux éléments).

#### Scenario: Ouverture hors ligne
- **WHEN** l'application est ouverte en mode `mock` sans connexion réseau à un backend
- **THEN** tous les écrans s'affichent avec leurs données fictives

#### Scenario: Mode API explicite
- **WHEN** l'application est ouverte avec `VITE_API_MODE=api`
- **THEN** aucun écran couvert par l'API n'affiche de donnée issue des jeux fictifs

### Requirement: Signalement des écrans sans équivalent backend
Les écrans dont la fonction n'a pas de module correspondant dans l'API actuelle (maintenance et réparations, rapports et analyses, stocks) SHALL être identifiés comme tels dans la documentation du frontend, afin que le recodage ultérieur sache qu'ils exigent une décision. En mode `api`, ces écrans SHALL en outre être masqués de la navigation et leurs adresses SHALL afficher la page « introuvable ».

#### Scenario: Consulter la liste des écrans non supportés
- **WHEN** un développeur consulte la documentation des écrans
- **THEN** il voit pour chaque écran s'il est couvert par l'API actuelle, partiellement couvert ou sans équivalent

#### Scenario: Écran masqué en mode API
- **WHEN** l'application tourne en mode `api`
- **THEN** la navigation ne propose pas les écrans sans équivalent backend
