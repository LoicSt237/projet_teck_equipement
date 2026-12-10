# Frontend EquipCore — design system et écrans

Application React (Vite, TypeScript, Tailwind) qui reprend les maquettes Stitch de `projet_gestion_equipement/design_interface`
avec un design system complet : thèmes clair et sombre, jetons, composants, états, responsive et animations.

**Deux modes de données**, choisis par `VITE_API_MODE` :

- `mock` (défaut) : données fictives, aucun appel réseau, aucune connexion demandée (un administrateur fictif est connecté).
  C'est le mode des tests unitaires et du catalogue.
- `api` : les écrans parlent à l'API réelle (`VITE_API_URL`) : connexion, jetons, droits par rôle, vraies créations et modifications.

`ECRANS.md` dit, écran par écran, ce que l'API couvre et ce qui reste à décider.

## Démarrer

Prérequis : Node 22 ou plus.

```bash
cd frontend
npm install
npm run dev
```

Ouvrir <http://localhost:5173>. Le catalogue du design system est sur **`/design`** : jetons, typographie, composants dans tous
leurs états, thèmes clair et sombre.

### Contre l'API réelle (sans Docker)

1. Depuis la racine du dépôt : PostgreSQL local, `npx prisma migrate deploy`, `npm run db:seed:demo`, puis `npm run dev` (API sur le
   port 3000). Le `.env` de la racine doit contenir `CORS_ORIGIN=http://localhost:5173` (voir le README racine, « Lancer l'API et le frontend ensemble en local »).
2. Créer `frontend/.env.development.local` (copie de `.env.example`) :

   ```
   VITE_API_MODE=api
   VITE_API_URL=http://localhost:3000
   ```
3. `npm run dev` dans `frontend/`, ouvrir <http://localhost:5173/connexion>. Comptes de démonstration (mot de passe `Demo!2026pass`) :
   `admin@demo.local`, `responsable@demo.local`, `auditeur@demo.local`, `employe@demo.local`.

Sans `VITE_API_URL`, le mode `api` affiche un écran d'erreur de configuration plutôt que de planter. « Rester connecté » conserve la
session au rechargement ; décoché, un rechargement renvoie à la connexion.

En mode `api` : **Maintenance** et **Rapports** sont masqués (adresses en page introuvable) faute de route côté API ; une route
réservée à un autre rôle affiche aussi la page introuvable (le serveur reste l'autorité, l'écran ne fait que masquer) ; les aperçus
`?etat=` sont ignorés ; la recherche texte des affectations est retirée (l'API ne l'offre pas).

**Import et vidage** : « Importer » (équipements, catégories) et « Vider la liste » (confirmation par mot de passe administrateur, ADMIN seulement) sont branchés sur `POST /equipments/import[/preview]`, `/categories/import` et `POST /<liste>/purge`. L'écran **Catégories** (`/categories`) est réservé à l'administrateur. En mode `mock` ces actions sont simulées.

### Docker

`frontend/Dockerfile` (build Vite puis nginx sans privilèges sur le port 8080, repli vers `index.html`) et le `docker-compose.yml` de la
racine (base, API, frontend, variables dans `.env.docker`, modèle `.env.docker.example`). `VITE_API_URL` est figé à la construction
(`--build-arg`) et doit être l'adresse de l'API **vue du navigateur**. Ces fichiers sont validés (`docker compose config`) mais le
développement courant se fait sans Docker.

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérification des types puis version de production dans `dist/` |
| `npm run preview` | Sert la version compilée (utilisée par les tests de bout en bout) |
| `npm run lint` | ESLint **et** contrôle « aucune couleur écrite en dur hors des jetons » |
| `npm run typecheck` | TypeScript, sans rien produire |
| `npm test` | Tests unitaires et de composants (Vitest, Testing Library) |
| `npm run test:e2e` | Navigateur réel (Playwright + Chrome installé), mode `mock` : aucun défilement horizontal et audit d'accessibilité axe sur les 20 écrans, deux thèmes. Lancer `npm run build` avant. |
| `npm run test:e2e:api` | Navigateur réel contre l'**API réelle** : remet à zéro la base `*_test`, y charge le jeu de démonstration, lance l'API (3300) et le frontend compilé en mode `api` (4300), puis rejoue connexion, création, affectation, retour, déconnexion, page introuvable, plus débordement et axe sur les écrans branchés. Prérequis : PostgreSQL local et `TEST_DATABASE_URL` (base migrée, nom finissant par `_test`). |

Le jeu `test:e2e:api` simule aussi **une caméra** : Chrome diffuse une vidéo qui montre le QR code `INV-0003` (fabriquée par `scripts/make-qr-video.cjs` dans `.e2e-media/`), ce qui permet de tester le scan de bout en bout sans téléphone. `scripts/refresh-fixtures.cjs` met à jour les réponses d'API enregistrées (`src/test/fixtures/api/`) quand l'API gagne des champs.

## Scanner, étiquettes et fiches PDF

- **Numéro d'inventaire** : chaque équipement a un `INV-0042`, attribué par le serveur. Il se saisit avec ou sans préfixe (`42`, `inv-42`).
- **QR code** : il encode l'adresse de la fiche (`<site>/e/<identifiant>`), rien d'autre. `/e/<identifiant>` est une page publique (sans connexion) ; connecté, on y trouve le lien vers la fiche complète. Étiquettes imprimables sur `/etiquettes` (21 par page A4), PDF d'une fiche complète depuis l'écran d'un équipement, PDF de plusieurs fiches depuis la sélection de la liste (100 au plus).
- **Scanner** (`/scanner`) : caméra du PC ou du téléphone, ou saisie du numéro (un lecteur USB / Bluetooth tape le numéro puis Entrée). Mode inventaire : choisir une campagne en cours, chaque scan pointe l'équipement ; localisation constatée facultative.
- **La caméra exige HTTPS** (sauf sur `localhost`). Sur un téléphone, avant le déploiement, ouvrir le site par `http://adresse-du-pc:5173` ne donne PAS la caméra : l'écran l'explique et propose la saisie.

### Contrôle manuel sur téléphone (à faire une fois le site en HTTPS)

1. Ouvrir le site en HTTPS sur le téléphone, se connecter avec un compte responsable ou administrateur.
2. Sur le PC : ouvrir un équipement, « Télécharger le QR (PNG) » ou imprimer l'étiquette (`/etiquettes`).
3. Téléphone, menu « Scanner » : accepter la permission de la caméra ; viser l'étiquette à 15 à 30 cm. Le bip retentit, le résumé de l'équipement s'affiche.
4. Mode inventaire : créer une campagne pour un service (écran Inventaires), la choisir dans « Mode inventaire », scanner deux équipements du service : le compteur « n / total » avance, un second scan du même équipement dit « déjà vérifié », un équipement d'un autre service est refusé.
5. Vérifier aussi : lampe torche (si le téléphone la permet), refus de la permission (message avec la marche à suivre), étiquette mal éclairée (le conseil apparaît après 10 secondes).

## Application installable (PWA, niveau A) et mobile

L'application s'installe sur l'écran d'accueil d'un téléphone ou d'un ordinateur. **Niveau A : installable seulement.** Elle a toujours besoin du réseau : **aucune donnée n'est mise en cache** (ni réponse d'API, ni page), donc jamais de liste périmée. Le travail hors ligne (cache de lecture, pointage différé) n'est pas fait : ce serait un autre changement.

- **Ce qui est livré** : manifeste (`public/manifest.webmanifest`), icônes générées par `node scripts/make-icons.mjs` (`public/icons/`), service worker minimal `public/sw.js` (navigations seulement, réseau d'abord ; seul `/offline.html` et son icône sont précachés), page « Connexion requise » (`public/offline.html`), invitation à installer (Chrome/Edge/Android : bouton qui déclenche l'invite native ; Safari : explication « Partager » puis « Sur l'écran d'accueil » ; écartée = absente 30 jours ; jamais affichée dans l'application installée), bandeau « Nouvelle version disponible » (jamais de rechargement imposé : différé tant qu'un formulaire est modifié ou qu'un scan est en cours), retrait des service workers et des caches à la déconnexion.
- **Mobile** : barre basse à cinq emplacements (Accueil, Parc, **Scanner** au centre, Inventaires — ou Affectations pour un rôle sans inventaires —, puis « Plus »), zones sûres (`viewport-fit=cover`, `env(safe-area-inset-*)`). Scanner sur téléphone : compteur d'avancement épinglé, feuille de résultat (couleur + icône + titre, bip et vibration), liste de contrôle de la campagne, saisie du numéro en secours, états de caméra expliqués pas à pas.
- **Maquettes** : `/design/mobile` (13 écrans en cadre de téléphone, 360/390/430 px, clair/sombre, trois rôles), même en mode `mock`.
- **HTTPS obligatoire** : service worker, installation et caméra n'existent qu'en HTTPS (ou sur `localhost`). Le worker n'est enregistré qu'en production.
- **nginx** : `/sw.js`, `/manifest.webmanifest` et `/offline.html` sont servis sans cache durable (sinon une nouvelle version ne serait jamais détectée). `Permissions-Policy` autorise la caméra pour le site (`camera=(self)`).

### Ce qui est testé automatiquement

Manifeste et icônes (champs, tailles réelles, `start_url` dans le `scope`, couleurs égales aux jetons), source du service worker (aucun `cache.put`, précache limité, pas de `skipWaiting` automatique), `nginx.conf` (analyse statique), invitation (invite native, Safari, déjà installée, écartée 30 jours, stockage bloqué), mise à jour différée, barre basse et scanner mobile (tests unitaires) ; e2e en émulation iPhone 14 et Pixel 7 (barre basse, tactile, débordement, axe, deux thèmes) ; e2e sur la version de production (`e2e/pwa.spec.ts` : installabilité selon Chrome, caches vides de données, page hors ligne puis « Réessayer », nettoyage à la déconnexion) ; e2e contre l'API réelle avec la caméra simulée (`e2e-api/scanner-mobile.spec.ts`).

**Captures de référence** de la galerie (`e2e/__snapshots__/`, 3 largeurs × 2 thèmes) : comparées seulement sur demande, car les images dépendent du système et des polices (la CI Linux ne les compare pas). `VISUAL=1 npx playwright test e2e/mobile-gallery.visual.spec.ts` ; après un changement voulu, ajouter `--update-snapshots`, relire les images, les committer.

### Ce qui n'est PAS testé automatiquement (contrôle manuel, à faire une fois le site en HTTPS)

L'émulation ne remplace pas un vrai téléphone : le moteur de Safari, la vraie caméra d'une application installée, les entêtes réels de nginx et le geste d'installation ne sont pas couverts.

1. **Android (Chrome)** : ouvrir le site en HTTPS, se connecter ; le bandeau « Installer EquipCore » apparaît ; l'installer, ouvrir depuis l'écran d'accueil : plein écran, sans barre d'adresse, couleur de barre d'état correcte (clair et sombre).
2. **iPhone (Safari)** : le panneau « Installer EquipCore sur l'iPhone » apparaît ; Partager → Sur l'écran d'accueil → Ajouter ; l'ouvrir depuis l'icône.
3. **Caméra dans l'application installée** (point le plus fragile, surtout sur iPhone) : Scanner → accepter la permission ; viser une étiquette ; bip, vibration (Android), feuille de résultat ; refuser la permission pour vérifier le message (réglages du téléphone).
4. **Zones sûres** : sur un téléphone à encoche, la barre basse ne passe pas sous l'indicateur de geste ; en paysage, rien n'est caché par l'encoche.
5. **Sans réseau** : mode avion puis ouvrir l'application : écran « Connexion requise » ; réseau rétabli puis « Réessayer ».
6. **Mise à jour** : déployer une nouvelle version, rouvrir l'application : bandeau « Nouvelle version disponible » sans rechargement forcé ; « Recharger » l'active.
7. **En-têtes** : `curl -I https://<site>/sw.js` et `/manifest.webmanifest` montrent `Cache-Control: no-cache` et les bons types ; `Permissions-Policy` contient `camera=(self)`.

## Voir un écran dans un état précis

Chaque écran lit un paramètre d'adresse pour montrer ses états sans toucher au code :

- `?etat=chargement` : squelettes de chargement
- `?etat=vide` : état vide (avec l'action suivante proposée)
- `?etat=erreur` : échec de chargement, et échec de l'envoi pour les formulaires

Exemple : <http://localhost:5173/equipements?etat=vide>.

## Structure

```
src/
  api/          client HTTP (enveloppe, erreurs, rafraîchissement du jeton), useMutation, useSimulated
  app/          routes (AppRoutes.tsx) et navigation (nav.ts)
  config/       lecture de VITE_API_MODE / VITE_API_URL (erreur claire si mal configuré)
  session/      SessionProvider (connexion, déconnexion), droits par rôle (miroir du backend), gardes de routes
  components/
    ui/         composants du design system (Button, Input, Table, Modal…), testés
    layout/     coque de l'application (barre latérale, barre basse mobile, en-tête)
    charts/     graphiques (barres, anneau, courbe) sans bibliothèque externe
  data/         types (miroir des réponses de l'API), données fictives, hooks de lecture
    mock/       jeux de données déterministes (« maintenant » fixé au 4 novembre 2026)
    providers/  MockDataProvider et hooks (useEquipments, useUsers…)
  design/       lecture des jetons côté TypeScript
  lib/          format.ts (nombres, FCFA, dates à la française) et useForm.ts (formulaires)
  pages/        un dossier par écran
  styles/       tokens.css (source unique des couleurs, espacements, polices) et index.css
  theme/        choix clair / sombre / système, mémorisé sur l'appareil
tests/          tests transverses : contraste, typographie, mouvement, adaptation
e2e/            tests Playwright en mode mock (débordement, accessibilité)
e2e-api/        tests Playwright contre l'API réelle (parcours, débordement, accessibilité)
```

## Les jetons : une seule source

Toutes les couleurs, polices, espacements, rayons et durées d'animation vivent dans **`src/styles/tokens.css`**, en variables CSS
(les couleurs sont des triplets RGB, pour que Tailwind gère la transparence). Le thème sombre redéfinit les mêmes variables sous
`[data-theme="dark"]`. `tailwind.config.ts` ne fait que les exposer sous forme de classes (`bg-surface`, `text-text-muted`,
`border-border`…).

Règle vérifiée à chaque `npm run lint` : **aucune couleur écrite en dur** (`#fff`, `rgb(…)`, classes `bg-red-500`) en dehors de
`tokens.css`. Pour changer une couleur, modifier le jeton ; les deux thèmes et les tests de contraste (`tests/contrast.test.ts`,
rapport minimal WCAG AA) suivent.

Points de rupture : cartes sous 640 px, tableau compact de 640 à 1279 px, tableau complet dès 1280 px ; variantes tactiles
`coarse:` (cibles de 44 px) et `fine:` (souris, plus compact).

## Ajouter un composant

1. Créer `src/components/ui/MonComposant.tsx`. Utiliser uniquement des classes issues des jetons, `cn()` pour combiner les classes,
   et un vrai élément HTML (bouton, champ…) avant tout `div` cliquable.
2. Couvrir tous les états : normal, survol, focus visible, désactivé, chargement, erreur si le composant s'y prête. Les cibles
   tactiles font au moins 44 px (`min-h-touch`), la couleur ne porte jamais seule une information (icône ou texte en plus).
3. Écrire un test dans le même dossier (`MonComposant.test.tsx`) : rôles et noms accessibles, clavier, états.
4. L'ajouter au catalogue `src/pages/design/` pour qu'il soit visible dans les deux thèmes.
5. Lancer `npm run lint && npm run typecheck && npm test`.

## Ajouter un écran

1. Créer `src/pages/mon-ecran/MonEcranPage.tsx` et le brancher dans `src/app/AppRoutes.tsx` (et `nav.ts` s'il apparaît dans le menu).
2. Lire les données par un hook de `src/data/providers` : il gère chargement, vide, erreur et les aperçus `?etat=…`. Si la donnée
   n'existe pas, l'ajouter à `src/data/mock/` **avec la forme exacte de la réponse de l'API**, et fournir son `remote` (appel
   réel) dans `resources.ts` : sans `remote`, l'écran reste sur les données fictives même en mode `api`.
3. Formulaires : `useForm` (`src/lib/useForm.ts`) fournit validation après départ du champ, focus sur le premier champ invalide,
   protection contre le double envoi et retours du « serveur ». Les règles de validation reprennent celles du backend. En mode `api`,
   l'envoi passe par `useApi()` et `apiErrorToSubmitResult` (erreur 400/409 rattachée au bon champ) ; les messages utilisent
   `useSimulated()` (le suffixe « (simulation) » n'apparaît qu'en mode `mock`) ; les actions réservées utilisent `useCan()`.
4. Ajouter une ligne à `ECRANS.md` : maquette d'origine, ce que l'API couvre, ce qui n'a pas d'équivalent.
5. Ajouter l'écran à `e2e/screens.ts` (et `e2e-api/layout.spec.ts` s'il est branché) pour qu'il entre dans les contrôles de débordement
   et d'accessibilité. Déclarer ses droits dans `src/session/access.ts`.
6. Tests en mode `api` : banc `src/test/apiHarness.tsx` (faux serveur) avec des réponses réelles de l'API enregistrées dans
   `src/test/fixtures/api/` ; ne pas inventer la forme des réponses.

## Accessibilité

Visée : WCAG 2.1 AA. Contrastes testés (`tests/contrast.test.ts`), focus visible partout, modales avec piège de focus et fermeture
à Échap (le focus revient au bouton d'ouverture), listes déroulantes et onglets au clavier, annonces par lecteur d'écran des
erreurs et des changements d'état, respect de `prefers-reduced-motion`. L'audit axe (`npm run test:e2e`) ne doit relever aucune
violation grave ou critique.

## Limites connues

- En mode `mock`, les enregistrements sont **simulés** (notification « simulation ») et ne modifient pas les données fictives.
- Le jeton de rafraîchissement est stocké dans `localStorage` (« Rester connecté ») : à remplacer par un cookie `HttpOnly` au
  déploiement.
- Maintenance, Rapports et stocks de consommables n'ont pas de route côté API : masqués en mode `api` (décision à prendre, voir `ECRANS.md`).
- Application installable de **niveau A** seulement : aucun cache de données, pas de travail hors ligne (voir « Application installable »).
- Le dessin du code QR de la fiche d'un équipement demande une bibliothèque, non ajoutée.
