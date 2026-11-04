# Proposal

## Why

Le frontend de l'ancien projet (`projet_gestion_equipement`) repose sur ~18 maquettes Stitch en HTML statique et sur un design system « Technical Precision » **uniquement sombre**. Il manque un mode clair, des états interactifs documentés, des animations, des règles responsive et une bibliothèque de composants réutilisables. Le nouveau backend modulaire est prêt (41/45 tâches) : c'est le bon moment pour fixer l'identité visuelle et les écrans **avant** de recoder le frontend, afin que ce recodage ne soit qu'un branchement sur l'API.

## What Changes

- Création d'un **design system** (jetons de design) : palette sémantique avec **thèmes clair et sombre**, hiérarchie typographique, échelle d'espacement, rayons, élévations, durées et courbes d'animation.
- Création d'une **bibliothèque de composants React réutilisables** (boutons, champs, tableaux, badges de statut, cartes, modales, navigation, toasts, états vides/chargement/erreur) avec tous leurs **états interactifs** (repos, survol, focus clavier, actif, désactivé, chargement, erreur).
- **Refonte des ~18 maquettes** de `design_interface` sous forme d'écrans React alimentés par des données fictives (aucun appel API dans ce changement), **responsives** (mobile, tablette, bureau) et **animés**.
- Un **catalogue de design** (route `/design`) qui montre les jetons, les composants et leurs états dans les deux thèmes.
- Un **sélecteur de thème** (clair / sombre / système) mémorisé côté navigateur.
- Hors périmètre : branchement à l'API, authentification réelle, tests de bout en bout, déploiement du frontend (ils font l'objet d'un changement ultérieur « recodage du frontend »).

## Capabilities

### New Capabilities
- `design-system`: jetons de design (couleurs clair/sombre, typographie, espacement, rayons, élévations, mouvement), règles d'accessibilité (contraste, focus, réduction des animations) et bibliothèque de composants avec leurs états interactifs.
- `screen-mockups`: écrans de l'application (connexion, tableau de bord, équipements, affectations, inventaires, organisation, utilisateurs, audit, paramètres, etc.) refaits en React, responsives et animés, utilisant uniquement le design system et des données fictives.

### Modified Capabilities
<!-- Aucune : le backend n'est pas modifié. -->

## Impact

- **Nouveau dossier `frontend/`** dans `projet_teck_equipement` (React 19 + Vite + TypeScript + Tailwind 3 piloté par des variables CSS). Il est indépendant du backend : aucun fichier `src/` ou `prisma/` n'est touché.
- **CI** : le workflow GitHub existant est conservé ; un job (lint + typecheck + build) du frontend sera ajouté.
- **Dépendances** : `react`, `react-dom`, `react-router-dom`, `lucide-react`, `tailwindcss`, `vite` (mêmes familles que l'ancien frontend, versions à jour).
- **Référence en lecture seule** : `D:\projet\projet_gestion_equipement\design_interface` (maquettes et `DESIGN.md`) et `frontend/` (pages à reprendre plus tard).
- **Point d'attention** : certaines maquettes (maintenance, rapports, stocks) n'ont pas de module équivalent dans le nouveau backend ; elles sont conservées comme maquettes et signalées comme telles dans `design.md`.
