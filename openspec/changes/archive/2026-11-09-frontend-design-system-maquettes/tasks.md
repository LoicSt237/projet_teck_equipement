# Tasks

## 1. Socle du frontend

- [x] 1.1 Créer `frontend/` (Vite + React 19 + TypeScript, Tailwind 3.4, react-router, lucide-react, polices `@fontsource` Inter et JetBrains Mono) ; vérifier que `npm run build` et `npm run typecheck` réussissent dans `frontend/`
- [x] 1.2 Configurer Vitest + Testing Library et le lint (`eslint`) ; vérifier qu'un test témoin et `npm run lint` passent
- [x] 1.3 Ajouter un job `frontend` au workflow GitHub (lint, typecheck, tests, build) sans toucher au job du backend ; vérifier qu'un push produit un run vert des deux jobs

## 2. Jetons de design et thèmes

- [x] 2.1 Définir les jetons primitifs et sémantiques (couleurs clair/sombre, typographie, espacement 4 px, rayons, élévations, durées, courbes) dans un fichier unique et brancher la configuration Tailwind dessus ; vérifier que les classes utilitaires lisent les variables CSS
- [x] 2.2 Fixer les valeurs de couleur par calcul de contraste et écrire le test WCAG (texte ≥ 4,5:1, éléments d'interface ≥ 3:1, les deux thèmes) ; vérifier que le test passe et qu'il échoue si on dégrade volontairement une paire
- [x] 2.3 Implémenter le fournisseur de thème (clair / sombre / système, script anti-éclair, mémorisation protégée par `try/catch`) avec tests : préférence système, choix mémorisé, stockage bloqué
- [x] 2.4 Ajouter la règle de lint / le script interdisant les couleurs hexadécimales littérales hors du fichier de jetons ; vérifier qu'il échoue sur un fichier d'essai puis passe sur le code réel
- [x] 2.5 Définir l'échelle typographique, la grille 4/8/12 colonnes et les utilitaires de mouvement (dont `prefers-reduced-motion`) ; vérifier par test que les animations de déplacement sont neutralisées en mode « réduire les animations »

## 3. Bibliothèque de composants

- [x] 3.1 Composants de base : Button (variantes, tailles, chargement), Input, Select, Checkbox, Switch, avec états repos/survol/focus/actif/désactivé/erreur ; vérifier par tests de composants (chargement = largeur conservée et clics ignorés ; erreur = message lié au champ)
- [x] 3.2 Composants d'affichage : Badge de statut (texte + icône + couleur), Card, Table avec variante cartes sur mobile, Pagination, Tabs, Skeleton, EmptyState, ErrorState ; vérifier par tests et par l'absence de couleur littérale
- [x] 3.3 Composants superposés : Modal, Drawer, Menu, Tooltip, Toast avec focus piégé, fermeture clavier et retour du focus ; vérifier par tests d'accessibilité (Tab, Échap, focus restitué)
- [x] 3.4 Coque d'application : barre latérale bureau, barre haute, navigation basse / tiroir mobile, sélecteur de thème, transition entre pages ; vérifier la bascule de navigation aux points de rupture
- [x] 3.5 Composants de graphiques sobres (barres, anneau, tendance) lisibles dans les deux thèmes ; vérifier le contraste des séries par test
- [x] 3.6 Catalogue `/design` : jetons, composants et tous leurs états, bascule de thème ; vérifier que la page s'affiche sans données et que chaque composant y figure
- [x] 3.7 Ajouter le pied de page minimal (produit, © de l'année, version) à la coque d'application ; vérifier qu'il reste en bas de la fenêtre sur un contenu court, qu'il ne masque pas la navigation basse à 375 px, sans défilement horizontal, dans les deux thèmes (contrôles de débordement et axe de la tâche 8)

## 4. Couche de données fictives

- [x] 4.1 Créer les jeux de données fictives (équipements, affectations, utilisateurs, départements, inventaires, journaux d'audit, indicateurs du tableau de bord) au format des réponses de l'API actuelle, incluant cas vides et textes très longs ; vérifier par test de typage et par un test qui interdit tout appel réseau
- [x] 4.2 Créer les fournisseurs de données (délai simulé, paramètre d'aperçu `?etat=vide|chargement|erreur`) ; vérifier que chaque état est atteignable par test

## 5. Écrans d'authentification et pilotage

- [x] 5.1 Refaire Connexion et Inscription (formulaires validés en ligne, états d'erreur) ; vérifier la validation (champ obligatoire vide → erreur, focus, pas d'envoi) et l'affichage mobile/bureau
- [x] 5.2 Refaire le Tableau de bord (indicateurs, graphiques, activité récente) avec squelette, état vide et état d'erreur ; vérifier dans les deux thèmes
- [x] 5.3 Refaire Rapports et analyses ; vérifier l'affichage dans les deux thèmes et marquer l'écran « sans équivalent API » dans `ECRANS.md`

## 6. Écrans équipements et affectations

- [x] 6.1 Refaire le Parc d'équipements (recherche, filtres, tableau / cartes sur mobile, pagination, état vide) ; vérifier l'absence de défilement horizontal à 360 px
- [x] 6.2 Refaire le Détail d'un équipement (fiche, historique des affectations, actions) ; vérifier l'affichage des identifiants en police à chasse fixe
- [x] 6.3 Refaire Nouvel équipement ; vérifier la validation et l'état de soumission
- [x] 6.4 Refaire Affectations des ressources (affecter, transférer, retourner en modales) ; vérifier le piège de focus et la fermeture clavier
- [x] 6.5 Refaire Maintenance et réparations et Gestion des stocks / inventaires ; vérifier l'affichage et marquer le niveau de couverture API dans `ECRANS.md`
- [x] 6.6 Compléter le Parc d'équipements : tri par date d'ajout (plus récents / plus anciens), filtre de période « du / au » avec calendrier conservé dans l'adresse, colonne « Actions » à boutons-icônes (voir, modifier, supprimer avec confirmation et règles de l'API) ; vérifier la période incohérente, la suppression refusée d'un équipement affecté, le nom accessible des boutons, l'absence de défilement horizontal à 360 px, et noter le filtre de période « sans équivalent API » dans `ECRANS.md`

## 7. Écrans organisation, utilisateurs, audit et paramètres

- [x] 7.1 Refaire Départements et Nouveau département ; vérifier validation et états
- [x] 7.2 Refaire Gestion des utilisateurs et Nouvel utilisateur (rôles, statut) ; vérifier validation et badges de rôle accessibles
- [x] 7.3 Refaire Audit et journaux système (filtres, détail en modale) ; vérifier les états et l'affichage mobile
- [x] 7.4 Refaire Paramètres de sécurité et Préférences système, avec le choix de thème (clair/sombre/système) ; vérifier que le choix persiste après rechargement
- [x] 7.5 Ajouter l'écran « page introuvable » et l'écran « accès refusé » ; vérifier la route inconnue

## 8. Responsive, animations et accessibilité — vérifications d'ensemble

- [x] 8.1 Test Playwright (360, 768, 1280 px × deux thèmes) : aucun défilement horizontal de la page sur chaque écran ; vérifier qu'il passe sur les 20 écrans
- [x] 8.2 Passer chaque écran en revue au clavier et avec un audit d'accessibilité automatique (axe) dans les deux thèmes ; vérifier qu'aucune violation grave ne subsiste
- [x] 8.3 Revue visuelle par captures (mobile, tablette, bureau × clair, sombre) comparées aux maquettes d'origine ; vérifier avec l'utilisateur et consigner les écarts acceptés
- [x] 8.4 Rédiger `frontend/README.md` et `frontend/ECRANS.md` (démarrage, structure, jetons, comment ajouter un composant, couverture API par écran) ; vérifier qu'un nouvel arrivant peut lancer `npm run dev` et ouvrir `/design`
- [x] 8.5 Vérifier le job de CI du frontend sur GitHub (lint, typecheck, tests, build) ; vérifier le run vert

## Workflow follow-up

- Revue de la proposition de recodage du frontend (branchement à l'API) à ouvrir comme changement séparé.
- Décider, écran par écran, du sort des maquettes sans équivalent backend (maintenance, rapports, stocks).
