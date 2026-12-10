# Design

## Context

Voir `proposal.md`. État observé :

- `index.html` : pas de manifeste, de `theme-color` ni de `viewport-fit=cover` ; `public/` ne contient que `favicon.svg`. Aucun service worker ni bibliothèque PWA.
- `AppShell` : barre basse à 4 destinations principales + « Plus » (`nav.ts`, champ `primary`) ; elle utilise déjà `env(safe-area-inset-bottom)`, sans effet faute de `viewport-fit=cover`. Le scanner (`/scanner`) est une destination secondaire, donc dans « Plus ».
- Le scanner (`ScannerPage`, composant isolé `QrScanner`) fonctionne en deux colonnes sur grand écran, empilées sur mobile. Le jeu e2e contre l'API simule déjà une caméra (vidéo Y4M avec un QR).
- Les écrans réels sont responsive et passent les contrôles de débordement à 360/375/768/1280 px. Les maquettes d'origine (Stitch) sont des écrans de bureau.
- Nginx (`frontend/nginx.conf`) met `no-cache` sur `/` et un cache immuable sur `/assets/` ; il ne connaît ni `/sw.js` ni le manifeste.
- Skills de design `impeccable` et `ui-ux-pro-max` : absents de la session au moment de la planification ; la conception s'appuie sinon sur les jetons et les règles du design system existant. À utiliser à l'application si disponibles.

## Goals / Non-Goals

**Goals:**
- Application installable (niveau A) avec expérience correcte au premier lancement, à la mise à jour et sans réseau.
- Scanner atteignable en un geste et utilisable à une main.
- Maquettes mobiles testables, qui deviennent les écrans réels et non des images.

**Non-Goals:**
- Aucun cache de l'application ni des données, aucun mode hors ligne (niveaux B et C).
- Pas de notifications push, de synchronisation en arrière-plan ni de publication en magasin.
- Pas de refonte des écrans de gestion (listes, formulaires) au-delà de ce que la barre basse et les zones sûres imposent.

## Decisions

1. **Manifeste et service worker écrits à la main, sans bibliothèque.** Le service worker minimal (`public/sw.js`, quelques dizaines de lignes) n'écoute que `fetch` pour les navigations : réseau d'abord, et en cas d'échec réseau uniquement, renvoie la page statique `offline.html` (précachée à l'installation, seul fichier mis en cache avec les icônes de cette page). Aucune réponse d'API, aucune page applicative n'est jamais stockée (spec « aucun cache de données »). *Alternative écartée* : `vite-plugin-pwa`/Workbox, qui apporterait un précache complet de l'application (c'est le niveau B) et de la configuration à désactiver.
2. **Enregistrement en production seulement.** `main.tsx` enregistre `/sw.js` si `import.meta.env.PROD` et `isSecureContext` ; jamais en développement ni dans les tests (évite les caches fantômes pendant le développement). Une fonction `unregisterServiceWorkers()` est appelée à la déconnexion pour supprimer tout cache applicatif géré par l'application.
3. **Mise à jour sans interruption.** Le nouveau service worker s'installe sans `skipWaiting()` ; l'application détecte l'état « waiting » via l'enregistrement, affiche le bandeau « Nouvelle version disponible » et ne recharge que sur action de l'utilisateur (`postMessage('SKIP_WAITING')` puis rechargement). Le bandeau est différé tant qu'un formulaire a des modifications non enregistrées (déjà suivi par `useForm`) ou qu'un scan est en cours.
4. **Invitation à installer par un hook `useInstallPrompt`.** Capture `beforeinstallprompt` (Chrome, Edge, Android), détecte le mode installé (`display-mode: standalone` et `navigator.standalone` pour iOS) et iOS Safari (agent utilisateur + absence de l'événement) pour afficher l'explication manuelle. L'état « écartée » est mémorisé dans `localStorage` (try/catch, comme le thème) pendant 30 jours. L'invitation s'affiche à un moment utile (page Scanner et accueil), jamais sur la connexion ni en plein scan.
5. **Navigation mobile : scanner central.** `nav.ts` gagne un champ `center: true` pour le scanner ; la barre basse affiche `primary` + le bouton central surélevé (cible de 56 px, contraste renforcé) + « Plus ». Pour 3 destinations principales (rôle sans inventaires) la grille s'adapte comme aujourd'hui. Les entrées de la barre restent filtrées par `visibleNavItems` (droits). Le composant du bouton central porte le libellé « Scanner » en texte (jamais l'icône seule).
6. **Zones sûres.** `viewport-fit=cover` dans `index.html` ; `padding` `env(safe-area-inset-*)` sur la barre basse, l'en-tête et le contenu en paysage. Contrôlé par captures en émulation (iPhone) ; l'effet réel sur appareil reste un contrôle manuel.
7. **Scanner mobile.** Sur écran étroit, `ScannerPage` passe en mise en page « plein écran » : le flux occupe la largeur, le compteur et la campagne sont épinglés en haut, les résultats montent dans une feuille basse (composant `Sheet`, réutilisant `Overlay` en variante basse déjà existante pour la modale mobile). Les résultats restent annoncés (`aria-live`) et l'historique des derniers scans reste accessible par la feuille. La logique (lecture, anti-répétition, pointage) ne change pas : seule la présentation est nouvelle.
8. **Maquettes = vrais composants.** `/design/mobile` (page du catalogue de design, hors navigation, accessible en mode `mock` et `api` pour l'administrateur) rend les composants réels (barre basse, feuille de résultat, états de la caméra, invitation, écran hors ligne) dans un cadre de téléphone (`max-width` fixe de 360/390/430 px, sélecteur de largeur et de thème), alimentés par les données fictives existantes. Les écrans de la galerie et ceux de l'application partagent les composants : pas de copie.
9. **Vérification.** (a) E2E mock et API en émulation `devices['iPhone 14']` et `devices['Pixel 7']` : parcours de scan avec la caméra simulée existante, débordement et axe aux 3 largeurs ; (b) captures de la galerie (3 largeurs × 2 thèmes) comparées à des références pour détecter les régressions visuelles ; (c) test d'installabilité : le manifeste est valide (champs requis, icônes réellement présentes et de la bonne taille, `start_url` dans le `scope`), et le service worker n'écoute que les navigations (pas de `cache.put` sur une requête d'API : test de la source du worker). Tout ce qui dépend d'un vrai téléphone est consigné dans une procédure de contrôle manuel (README).
10. **Déploiement.** `nginx.conf` : `location = /sw.js` et `location = /manifest.webmanifest` avec `Cache-Control: no-cache` et types MIME explicites ; `Service-Worker-Allowed` inutile (le worker est à la racine). Les icônes sont servies comme les autres fichiers statiques.
11. **Icônes.** Générées une fois à partir de `favicon.svg` par un script (`scripts/make-icons.mjs`) pour obtenir les PNG 192, 512, « maskable » (marge de sécurité de 20 %) et 180 (iOS) ; les PNG sont versionnés. Aucune génération au build.

## Risks / Trade-offs

- **Service worker fautif = application bloquée chez les utilisateurs.** Un worker qui met en cache `index.html` figerait une vieille version. Atténuation : aucun cache de navigation, `no-cache` sur `/sw.js`, test qui interdit tout `cache.put` hors `offline.html`, et un moyen de retrait (`unregisterServiceWorkers`).
- **iOS différent de Chrome** : pas d'invite native, caméra et permissions d'une PWA installée parfois réinitialisées, `beforeinstallprompt` absent. Atténuation : parcours d'explication dédié et contrôle manuel documenté ; on n'affirme rien de testé sur iOS tant qu'un iPhone réel ne l'a pas été.
- **HTTPS requis** pour le service worker et la caméra : en local sur le réseau, la PWA ne s'installe pas. Atténuation : tests sur `localhost` ; procédure de contrôle manuel après déploiement.
- **Bouton central surélevé** : peut gêner à 360 px avec 5 entrées. Atténuation : captures aux trois largeurs et libellés courts (`shortLabel`).
- **Maquettes sans les skills de design** : le jugement visuel repose sur le design system existant ; une relecture avec `impeccable` / `ui-ux-pro-max` reste souhaitable si ces skills redeviennent disponibles.
- **Captures de référence** : fragiles aux changements de police ; on les compare avec une tolérance et on les régénère explicitement (`--update-snapshots`).

## Open Questions

- Nom court de l'application sur l'écran d'accueil (« EquipCore » par défaut) et couleur de thème (jeton `primary`) : à confirmer à la relecture des maquettes.
