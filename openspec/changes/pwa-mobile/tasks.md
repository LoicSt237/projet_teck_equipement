# Tasks

## 1. Maquettes mobiles (galerie `/design/mobile`)

- [x] 1.1 Créer la page `/design/mobile` : cadre de téléphone (360, 390, 430 px), sélecteur de largeur et de thème, fonctionnant en modes `mock` et `api` sans appel réseau ; vérifier qu'aucun défilement horizontal n'apparaît aux trois largeurs et que la page n'est pas dans la navigation
- [x] 1.2 Composant de barre basse mobile avec le scanner au centre (champ `center` de `nav.ts`, cible de 56 px, libellé en texte, adaptation à 3 ou 4 destinations selon les droits) ; vérifier les rôles responsable, employé et auditeur aux trois largeurs
- [x] 1.3 Feuille de résultat de scan (`Sheet` basse) et écran de scanner plein écran avec compteur épinglé ; vérifier les états : scan simple, déjà vérifié, hors campagne, campagne clôturée, plusieurs scans rapprochés
- [x] 1.4 Maquettes du pointage d'une campagne, de l'accueil réduit et des quatre états de la caméra (refusée, absente, utilisée, page non sécurisée) ; vérifier le contenu, les contrastes dans les deux thèmes et les cibles de 44 px
- [x] 1.5 Maquettes des états PWA : invitation Chrome, explication Safari, « connexion requise », bandeau de mise à jour ; vérifier chaque libellé et chaque action
- [x] 1.6 Relecture visuelle (skills `impeccable` / `ui-ux-pro-max` si disponibles, sinon grille du design system) : hiérarchie, usage à une main, retour du scan lisible d'un coup d'œil ; consigner les corrections retenues
  - Relecture faite sur captures 360/390/430, clair et sombre (skills `impeccable` et `ui-ux-pro-max` absents de la session : grille du design system utilisée). Corrections retenues : bouton scanner surélevé passé au-dessus de la feuille (`z-10`) ; feuille de résultat raccourcie (nom sur 2 lignes, sélecteur d'issue sorti du cadre, viseur flexible) ; contraste du viseur factice en thème sombre (`bg-surface-sunken`) ; message « caméra refusée » adapté à l'application installée.

## 2. Installation (niveau A)

- [x] 2.1 `index.html` : manifeste, `theme-color` clair et sombre, `viewport-fit=cover`, icône iOS ; `public/manifest.webmanifest` ; script `scripts/make-icons.mjs` et icônes 192, 512, « maskable », 180 versionnées ; vérifier le manifeste par un test (champs requis, icônes existantes à la bonne taille, `start_url` dans le `scope`)
- [x] 2.2 Service worker minimal `public/sw.js` + `public/offline.html` (aucun cache de données, navigations seulement) et enregistrement en production sécurisée ; vérifier par test sur la source du worker qu'aucune requête d'API n'est mise en cache et qu'`offline.html` est le seul contenu précaché
- [x] 2.3 Écran « connexion requise » (au chargement) et message sur place en cas de perte de réseau en cours d'usage ; vérifier la reprise par « Réessayer » et la conservation des saisies d'un formulaire
- [x] 2.4 Hook `useInstallPrompt` et composants d'invitation (Chrome/Android, Safari) ; vérifier : invite native déclenchée, mode installé détecté, invitation écartée absente pendant 30 jours, stockage bloqué sans erreur
- [x] 2.5 Bandeau de mise à jour sans rechargement imposé (différé pendant une saisie ou un scan) et retrait des service workers à la déconnexion ; vérifier les deux scénarios de la spec
- [x] 2.6 `nginx.conf` : types MIME et `no-cache` pour `/sw.js` et le manifeste ; vérifier par analyse statique et par `vite preview` / requête réelle des en-têtes
  - Fait par analyse statique (`tests/nginx.test.ts`) ; nginx n'est pas installé ici (Docker indisponible) : les en-têtes réels sont à contrôler au 4.2 sur le serveur servi, puis après déploiement. Correction annexe : `Permissions-Policy` interdisait la caméra (`camera=()`), ce qui aurait cassé le scanner en production ; remplacé par `camera=(self)`.

## 3. Navigation et scanner mobiles

- [x] 3.1 Brancher la barre basse mobile dans `AppShell` (scanner central, « Plus » pour le reste), zones sûres (`env(safe-area-inset-*)`, paysage) ; vérifier les trois largeurs, les rôles, l'accès au scanner en un geste depuis une fiche
- [x] 3.2 `ScannerPage` en mise en page mobile (flux plein largeur, compteur épinglé, feuille de résultat, saisie de secours au-dessus du clavier) ; vérifier avec les tests existants du scanner (aucune régression) et de nouveaux cas mobiles
- [x] 3.3 Retour de pointage lisible (couleur + icône + libellé, bip, vibration) et états de caméra mobiles branchés sur le vrai composant ; vérifier chaque état par test avec la caméra simulée

## 4. Vérification d'ensemble

- [x] 4.1 E2E en émulation iPhone 14 et Pixel 7 (mock et API) : parcours de scan avec la caméra simulée, pointage d'une campagne, débordement et axe aux trois largeurs, deux thèmes ; ajouter la galerie aux contrôles ; captures de référence de la galerie
  - Fait : e2e iPhone 14 et Pixel 7 (`e2e/mobile-shell.spec.ts`, `e2e-api/scanner-mobile.spec.ts`), galerie aux contrôles, captures de référence (`e2e/mobile-gallery.visual.spec.ts`, images dans `e2e/__snapshots__/`, comparées sur demande avec `VISUAL=1` car propres à la machine de référence, donc absentes de la CI Linux).
- [x] 4.2 Audit d'installabilité (manifeste, icônes, service worker enregistré sur la version de production servie en local) et contrôle qu'aucune donnée n'est servie depuis un cache après modification côté serveur
- [x] 4.3 Repasser lint, typecheck, tests unitaires, build et e2e ; documenter (README, `frontend/ECRANS.md`) l'installation, l'exigence HTTPS, ce qui n'est PAS testé (iPhone réel, caméra d'une PWA installée) et la procédure de contrôle manuel pas à pas
