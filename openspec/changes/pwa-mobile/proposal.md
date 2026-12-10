## Why

Le scan de QR codes et l'inventaire se font sur le terrain, avec un téléphone, une main libre et parfois un éclairage médiocre. Aujourd'hui l'application est seulement « responsive » : elle ne s'installe pas, le scanner est caché dans le tiroir « Plus » de la barre basse, les zones sûres des iPhone ne sont pas appliquées (`viewport-fit=cover` manque) et aucune maquette mobile n'existe (les maquettes d'origine sont des écrans de bureau).

## What Changes

- **Application installable (niveau A)** : manifeste, icônes (192, 512, « maskable », iOS), `theme-color` clair et sombre, affichage plein écran, démarrage sur l'accueil, `viewport-fit=cover`. Un service worker minimal, **sans aucun cache de données**, rend l'installation possible ; il ne rend pas l'application utilisable sans réseau.
- **Invitation à installer** : sur Chrome et Android, bouton qui déclenche l'invite du navigateur ; sur Safari (iPhone, iPad), explication « Partager puis Sur l'écran d'accueil ». Elle n'apparaît jamais dans l'application déjà installée et peut être écartée durablement.
- **Écran « connexion requise »** : sans réseau, un message clair avec un bouton « Réessayer » remplace l'écran blanc ; aucune donnée n'est servie depuis un cache.
- **Mise à jour** : quand une nouvelle version est disponible, un bandeau propose de recharger, sans interrompre une saisie ni un scan en cours.
- **Navigation mobile centrée sur le terrain** : barre basse avec le **scanner en action centrale** (Accueil, Parc, Scanner, Inventaires, Plus), conçue pour l'usage à une main.
- **Maquettes mobiles** : galerie d'écrans React sur les jetons existants (`/design/mobile`), relue à 360, 390 et 430 px : navigation, scanner plein écran, résultat de scan en feuille basse, pointage d'une campagne, accueil réduit, et états propres à la PWA (installation, hors ligne, mise à jour, caméra refusée, caméra en cours d'utilisation).
- **Scanner repensé pour le mobile** : plein écran, retour de scan lisible d'un coup d'œil (compteur toujours visible, résultat en feuille basse), bascule scan simple / mode inventaire.
- **Tests** : émulation iPhone et Pixel avec la caméra simulée du jeu e2e existant (parcours de scan à 390 px), captures de la galerie, audit d'installabilité (manifeste et service worker valides).
- Hors périmètre : cache hors ligne de l'application ou des données (niveau B), inventaire hors ligne avec synchronisation (niveau C), notifications push, publication dans un magasin d'applications. Le HTTPS et la caméra d'une PWA installée sur un vrai iPhone restent un contrôle manuel après le déploiement.

## Capabilities

### New Capabilities

- `pwa-installability`: manifeste, icônes, service worker minimal, invitation à installer, écran « connexion requise » et mise à jour de la PWA.
- `mobile-navigation`: barre basse mobile avec le scanner en action centrale, zones sûres, cibles tactiles et usage à une main.
- `mobile-scanner`: parcours de scan sur téléphone (plein écran, feuille de résultat, compteur d'inventaire, états caméra) et sa vérification en émulation mobile.
- `mobile-mockups`: galerie de maquettes mobiles testables et relue aux trois largeurs de référence.

### Modified Capabilities

<!-- Les specs principales (design-system, screen-mockups) restent inchangées : la galerie mobile est une nouvelle capacité. -->

## Impact

- Code : `frontend/index.html`, `frontend/public/` (manifeste, icônes), `frontend/vite.config.ts`, service worker, `frontend/src/components/layout/AppShell.tsx` et `src/app/nav.ts` (barre basse), `src/pages/scanner/`, nouvelle page `src/pages/design/` (galerie mobile), composant d'invitation à installer, `src/session/access.ts` si la galerie est exposée.
- Dépendances : aucune bibliothèque PWA n'est exigée (manifeste et service worker écrits à la main, quelques dizaines de lignes) ; à confirmer dans la conception.
- Docker / déploiement : `nginx.conf` doit servir `/sw.js` et le manifeste sans cache long, avec les bons types MIME.
- Tests : unitaires, e2e en émulation mobile (mock et API), audit d'installabilité.
- Contrainte : le service worker et l'installation exigent HTTPS (sauf `localhost`), comme la caméra.
