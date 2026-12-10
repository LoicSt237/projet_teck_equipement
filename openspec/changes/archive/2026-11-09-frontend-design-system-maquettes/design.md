# Design

## Context

- **Référence visuelle** : `D:\projet\projet_gestion_equipement\design_interface` (18 écrans Stitch en HTML + PNG) et son `DESIGN.md` « Technical Precision » : thème sombre « carbone », bleu électrique en couleur principale, cyan discret en tertiaire, Inter + JetBrains Mono, base 8 px, rayons 8/16/4 px, profondeur par superposition tonale et non par ombres.
- **Frontend historique** (lecture seule) : React 19, Vite, Tailwind 3.4, react-router 7, lucide-react. Ses composants `ui/` (Button, Card, Input, Pagination, modales) et `charts/` (BarList, DonutChart, TrendChart…) sont des points de départ, pas du code à copier tel quel.
- **Backend** : API Express modulaire prête (équipements, affectations, inventaires, organisation, utilisateurs, audit, tableau de bord, fiche publique). Il n'a pas de module « maintenance », « rapports » ni « stocks » distincts (seul le statut d'équipement `IN_MAINTENANCE` existe).
- **Contraintes** : mobile d'abord, deux thèmes, animations sobres, accessibilité (contrastes, focus, réduction des animations). Ce changement ne branche aucune API.

## Goals / Non-Goals

**Goals:**
- Un design system exprimé en jetons, avec thèmes clair et sombre équivalents en qualité.
- Une bibliothèque de composants React réutilisable telle quelle au recodage.
- Les 18 écrans refaits, responsives, animés, avec états vide / chargement / erreur.
- Un catalogue `/design` qui sert de référence vivante et de support de revue.

**Non-Goals:**
- Appels API, authentification réelle, gestion d'état serveur (reportés au changement « recodage du frontend »).
- Création de nouveaux modules backend (maintenance, rapports, stocks).
- Application mobile native (le responsive web suffit ici).
- Internationalisation : l'interface reste en français.

## Decisions

**D1 — Emplacement : `frontend/` dans ce dépôt, paquet indépendant.**
Ce dossier devient la base du futur frontend : le recodage ne fera que remplacer la couche de données fictives. Alternative écartée : un dossier `design/` jetable, qui obligerait à tout migrer ensuite. Le backend et sa CI ne sont pas touchés ; un job séparé est ajouté.

**D2 — Pile : React 19 + Vite + TypeScript, Tailwind 3.4 piloté par variables CSS, react-router, lucide-react.**
Tailwind 3.4 est connu de l'équipe (ancien frontend) et son fichier de configuration peut référencer des variables CSS. Pas de bibliothèque de composants tierce : le design system est propre au produit et doit rester maîtrisé. Alternative écartée : shadcn/Radix comme base. Elle accélérerait l'accessibilité des modales et menus, mais ajoute une couche de styles à neutraliser ; à reconsidérer pour les seules primitives d'accessibilité (focus piégé, menus) si le coût devient élevé.

**D3 — Jetons à deux niveaux.**
- *Primitifs* : échelles de couleurs brutes (neutres, bleu, cyan, vert, ambre, rose) dans un fichier de jetons.
- *Sémantiques* : `surface`, `surface-raised`, `border`, `text`, `text-muted`, `primary`, `on-primary`, `success`, `warning`, `danger`, `info`, `focus-ring`… Seuls les jetons sémantiques sont utilisés par les composants. Chaque thème (`[data-theme="light"]`, `[data-theme="dark"]`) réassigne les mêmes noms sémantiques. Les couleurs sont stockées en triplets RVB pour permettre l'opacité Tailwind (`bg-primary/20`).
La teinte principale reste le bleu du système existant ; en thème clair, le bleu est assombri car `#3B82F6` sur blanc donne ~3,7:1, insuffisant pour du texte. Les valeurs finales sont fixées par calcul de contraste (voir D8), pas à l'œil.

**D4 — Gestion du thème.**
L'attribut `data-theme` est posé sur `<html>` par un petit script inline exécuté avant le premier rendu (évite l'éclair de mauvais thème). Trois modes : clair, sombre, système (`prefers-color-scheme`, suivi en direct). Le choix est mémorisé dans `localStorage`, toutes lectures/écritures entourées d'un `try/catch` (stockage bloqué = repli sur le système). `color-scheme` est déclaré pour les contrôles natifs.

**D5 — Typographie.**
Inter (texte) et JetBrains Mono (identifiants techniques), auto-hébergées via `@fontsource` pour éviter une dépendance à un CDN et un blocage du rendu. Échelle nommée : `display`, `h1`–`h3`, `body-lg`, `body`, `caption`, `label-mono`, avec une variante réduite des titres sur mobile. Les champs de saisie font 16 px minimum pour empêcher le zoom automatique d'iOS.

**D6 — Espacement et grille.**
Pas de 4 px (`1 = 4px`, `2 = 8px`, … `16 = 64px`). Points de rupture : mobile < 640 px (4 colonnes, marges 16 px), tablette 640–1023 px (8 colonnes, marges 24 px), bureau ≥ 1024 px (12 colonnes, marges 32 px). Conception mobile d'abord : les styles de base sont ceux du mobile.

**D7 — Mouvement.**
CSS pur (transitions et `@keyframes`) piloté par des jetons de durée (`fast` 120 ms, `base` 200 ms, `slow` 320 ms) et de courbe (`standard`, `emphasized`, `exit`). Seules `transform` et `opacity` sont animées (pas de propriétés de mise en page). Un bloc `@media (prefers-reduced-motion: reduce)` neutralise déplacements et mises à l'échelle. Entrée des listes en cascade avec décalage plafonné (max. 8 éléments animés) ; transition entre pages par fondu court. Alternative écartée : bibliothèque d'animation (Framer Motion) – poids et complexité injustifiés pour ces besoins.

**D8 — Vérifications automatiques de la qualité du design system.**
- Un test calcule les rapports de contraste WCAG des paires sémantiques (`text` sur `surface`, `on-primary` sur `primary`, etc.) dans les deux thèmes et échoue sous 4,5:1 (3:1 pour les éléments d'interface).
- Une règle de lint / un script interdit les couleurs hexadécimales littérales hors du fichier de jetons.
- Des tests de composants (Vitest + Testing Library) vérifient les états : désactivé, chargement (largeur conservée, clics ignorés), erreur (message lié au champ), focus piégé et retour du focus dans les modales.
- Un test de navigateur (Playwright, 360 / 768 / 1280 px) vérifie l'absence de défilement horizontal de la page sur chaque écran, dans les deux thèmes.

**D9 — Écrans : données fictives injectées par une couche unique.**
Les écrans lisent leurs données via de petits « fournisseurs » (hooks) qui, ici, renvoient des jeux de données locaux (avec délai simulé et paramètre d'aperçu `?etat=vide|chargement|erreur`). Au recodage, on remplace uniquement ces fournisseurs par des appels à l'API ; les écrans ne changent pas. Les types des données fictives suivent la forme des réponses de l'API actuelle quand elle existe (équipements, affectations, tableau de bord) afin de limiter les surprises.

**D10 — Structure de l'application.**
Une coque (barre latérale bureau, barre haute, navigation basse mobile, sélecteur de thème, pied de page minimal : produit, © de l'année, version) et des routes par écran, chargées à la demande. Le catalogue `/design` est une route comme les autres. Un fichier `ECRANS.md` documente chaque écran : maquette d'origine, couverture par l'API (couvert / partiel / sans équivalent) et décision attendue.

**D11 — Méthode de conception.**
Le travail de conception (palette, hiérarchie, composants, mise en page) s'appuie sur les compétences de conception installées (UI UX Pro Max, impeccable) et sur la règle « moins d'information, plus de clarté » de `regle_stitch_maquette.md` : ne garder à l'écran que ce qui sert à comprendre ou agir.

**D12 — Liste d'équipements : tri par date, période et actions par ligne.**
Le tri et la période portent sur la **date d'ajout au parc** (`createdAt`), la seule date que l'API sait déjà trier (`sortBy=createdAt`, `sortOrder=asc|desc`). La période se saisit avec deux champs date natifs (« du » / « au »), qui ouvrent le calendrier du navigateur, restent accessibles au clavier et au lecteur d'écran et suivent le thème, plutôt qu'un calendrier sur mesure. Tri et période vivent dans l'adresse avec les autres filtres. La colonne « Actions » regroupe trois boutons-icônes (voir, modifier, supprimer) ; la suppression réutilise la confirmation et les règles de la fiche (refusée si affecté, « retrait du parc » si historique). Sur mobile, les boutons figurent dans la carte. L'API actuelle n'accepte **aucun filtre de période** sur `/equipments` : il est simulé sur les données fictives et signalé dans `ECRANS.md` (le recodage devra ajouter par exemple `createdFrom` et `createdTo`).

## Risks / Trade-offs

- **Deux thèmes doublent la surface de vérification** → les jetons sémantiques et le test de contraste automatique la réduisent ; une revue visuelle par écran et par thème reste nécessaire (tâches dédiées).
- **Écrans sans backend** (maintenance, rapports, stocks) → risque de promettre des fonctions inexistantes. Atténuation : signalés dans `ECRANS.md` ; la décision (créer le module ou retirer l'écran) est prise au recodage.
- **Filtre de période sans équivalent API** (D12) → risque de promettre une fonction que le backend ne fournit pas. Atténuation : signalé dans `ECRANS.md` ; la décision (ajouter `createdFrom` / `createdTo` côté API, ou retirer le filtre) est prise au recodage.
- **Dérive entre maquettes React et recodage** → atténuée par D1 (même base de code) et D9 (couche de données isolée).
- **Poids des polices et animations sur appareils modestes** → sous-ensemble latin des polices, `font-display: swap`, animations limitées à `transform`/`opacity`.
- **Playwright** : téléchargement du navigateur long et lourd en CI → on lance ces tests en CI sur un seul navigateur ; si le coût est trop élevé, on les limite à l'exécution locale et on garde les tests de composants en CI.
- **Docker indisponible sur la machine de développement** n'impacte pas ce changement (le frontend se construit avec Node seulement).

## Migration Plan

Aucune migration : le dossier `frontend/` est neuf et indépendant du backend. Le déploiement du frontend est hors périmètre (changement ultérieur). Retour arrière : supprimer `frontend/` et le job de CI associé.

## Open Questions

Aucune question bloquante. Hypothèses prises et à corriger si besoin : interface en français uniquement ; couleur de marque conservée (bleu) ; pas de logo imposé (identité typographique « EquipCore » reprise des maquettes) ; un seul langage de design pour tous les rôles (pas de variantes par rôle).
