# Teck Équipement (EquipCore) — Présentation et Fonctionnalités

> Document de référence décrivant le projet, son architecture, ses rôles et l'ensemble de ses fonctionnalités (backend et frontend), conçu pour être facilement réutilisé dans d'autres documents (cahier des charges, présentation, documentation produit ou spécifications).

---

## 1. Vue d'ensemble du projet

**Teck Équipement** (interface **EquipCore**) est une application web full-stack et PWA (Progressive Web App) dédiée à la **gestion complète du parc d'équipements** d'une organisation : suivi des actifs, affectations aux employés/services/postes, campagnes d'inventaire par QR code, import/export Excel/CSV, tableau de bord décisionnel et traçabilité par journal d'audit.

### Pile technologique

| Couche | Technologies principales |
|---|---|
| **Backend (API)** | Node.js ≥ 20, TypeScript, Express 5, Prisma 6, PostgreSQL, Zod, JWT (`jsonwebtoken`), `bcrypt`, `multer`, `exceljs`, `helmet`, `express-rate-limit` |
| **Frontend (Web & PWA)** | React 19, TypeScript, Vite, Tailwind CSS, React Router 7, `lucide-react`, `qrcode`, `jsqr` (scan QR), `jspdf` (génération PDF) |
| **Stockage de fichiers** | Abstraction `FileStorage` : disque local en développement, stockage objet compatible S3 en production (`@aws-sdk/client-s3`) |
| **Tests & Qualité** | Vitest (unitaires et intégration PostgreSQL), Newman / Postman (tests API bout-en-bout), Playwright + axe-core (E2E navigateur et accessibilité), ESLint |

---

## 2. Rôles et contrôle d'accès (RBAC)

La sécurité repose sur 4 rôles gérés côté serveur (`src/shared/auth/permissions.ts`). Le rôle est attribué côté serveur (toute inscription publique crée par défaut un compte `EMPLOYE`).

| Rôle | Description |
|---|---|
| **`ADMIN`** | Contrôle total : gestion des utilisateurs, de l'organisation (départements, postes), des catégories, purge irréversible des listes et toutes les opérations de gestion. |
| **`RESPONSABLE`** | Gestion opérationnelle du parc : création/modification d'équipements, fournisseurs, affectations, transferts, retours, clôture des inventaires, import/export. |
| **`AUDITEUR`** | Contrôle et conformité : lecture du parc et des affectations, création et pointage des campagnes d'inventaire, consultation des équipements fantômes et du journal d'audit. |
| **`EMPLOYE`** | Consultation de base : lecture du tableau de bord, des équipements, des catégories, des fournisseurs, de l'organisation, des affectations, et modification de son propre profil/mot de passe. |

### Matrice des permissions principales

| Action | `ADMIN` | `RESPONSABLE` | `AUDITEUR` | `EMPLOYE` |
|---|:---:|:---:|:---:|:---:|
| Lire le tableau de bord, parc, catégories, fournisseurs, organisation, affectations | Oui | Oui | Oui | Oui |
| Lire les utilisateurs | Oui | Oui | Non | Non |
| Gérer les utilisateurs (créer, rôle, activer/désactiver, supprimer) | Oui | Non | Non | Non |
| Gérer les départements, postes et catégories (dont import) | Oui | Non | Non | Non |
| Gérer les équipements et fournisseurs (créer, modifier, supprimer) | Oui | Oui | Non | Non |
| Importer / Exporter des équipements (CSV / XLSX) | Oui | Oui | Non | Non |
| Affecter, transférer, retourner des équipements | Oui | Oui | Non | Non |
| Lire, créer et pointer les campagnes d'inventaire | Oui | Oui | Oui | Non |
| Clôturer une campagne d'inventaire | Oui | Oui | Non | Non |
| Consulter le journal d'audit | Oui | Oui | Oui | Non |
| Vider une liste entière (`list:purge`) | Oui | Non | Non | Non |

---

## 3. Fonctionnalités détaillées

### 3.1 Authentification et gestion des sessions
- **Connexion / Inscription** : authentification par e-mail (normalisé en minuscules) et mot de passe haché (`bcrypt`).
- **Jetons JWT & Refresh Tokens** :
  - Jeton d'accès JWT de courte durée (`15m` par défaut).
  - Jeton de rafraîchissement opaque stocké haché (SHA-256) en base (`RefreshToken`), révocable par utilisateur lors d'une déconnexion, d'un changement de mot de passe ou d'une désactivation de compte.
  - Option « Rester connecté » côté frontend.
- **Sécurité des comptes** : changement de mot de passe (`PATCH /auth/password`), limitation du nombre de tentatives de connexion (`express-rate-limit`).

### 3.2 Utilisateurs et structure organisationnelle
- **Utilisateurs** : profil complet (nom, prénom, e-mail, téléphone, pays, avatar, département, poste, rôle, statut actif/inactif).
- **Départements et Postes** : hiérarchie à deux niveaux (`Department` → `Position`), avec unicité du nom de poste par département.
- **Règle d'intégrité** : un utilisateur, département ou poste ciblé par une affectation active est protégé lors des opérations critiques (ex. refus de purge tant qu'une affectation active existe).

### 3.3 Gestion du parc d'équipements
- **Identification unique et numérotation automatique** :
  - Numéro de série unique (`serialNumber`).
  - **Numéro d'inventaire** (`INV-0042`) généré automatiquement par une séquence PostgreSQL (`inventorySeq`), croissant, jamais réutilisé et non modifiable via l'API. Recherche tolérante sur `INV-0042`, `inv-42` ou `42`.
  - Code-barres optionnel.
- **Cycle de vie et statuts (`EquipmentStatus`)** :
  - `AVAILABLE` (Disponible / En stock)
  - `ASSIGNED` (Affecté / En service)
  - `IN_MAINTENANCE` (En maintenance)
  - `A_COMPLETER` (À compléter — ex. fiche importée avec numéro de série provisoire `TMP-`)
  - `RETIRED` (Retiré du parc)
- **État fonctionnel (`EquipmentCondition`)** : `FONCTIONNEL` ou `NON_FONCTIONNEL`.
- **Métadonnées détaillées** : catégorie, fournisseur, marque, modèle, localisation, date et prix d'achat, date de fin de garantie, dates de mise en service / mise hors service, notes et photo.
- **Suppression intelligente** :
  - Refusée si l'équipement a une affectation active (`EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`).
  - Si l'équipement possède un historique (affectations passées ou inventaires), il ne peut pas être supprimé physiquement (`EQUIPMENT_HAS_HISTORY`) : l'interface propose de le passer au statut **Retiré (`RETIRED`)**.
- **Recherche, filtres et tri** : recherche textuelle (nom, numéro de série, marque, numéro d'inventaire), filtres par statut, catégorie, fournisseur, période d'ajout (`createdFrom` / `createdTo`), tri multi-critères et pagination synchronisée avec l'URL.

### 3.4 Affectations, transferts et retours
- **Cibles polymorphes (`AssigneeType`)** : un équipement peut être affecté à un **Utilisateur (`USER`)**, un **Département (`DEPARTMENT`)** ou un **Poste (`POSITION`)**.
- **Unicité garantie en base** : un index unique partiel garantit qu'un équipement ne peut avoir qu'une seule affectation `ACTIVE` à la fois, même en cas d'appels concurrents.
- **Affectation groupée (`POST /assignments/bulk`)** : permet d'affecter plusieurs équipements disponibles en une transaction « tout ou rien ».
- **Transfert (`POST /assignments/:id/transfer`)** : réaffectation directe d'un équipement vers un nouveau bénéficiaire avec traçabilité (`Transfer`), clôturant l'affectation précédente (`TRANSFERRED`) et créant la nouvelle (`ACTIVE`).
- **Retour (`POST /assignments/:id/return`)** : enregistrement du retour (`Return`) avec constat d'état (`GOOD`, `DAMAGED`, `LOST`), notes et remise à jour du statut de l'équipement.

### 3.5 Campagnes d'inventaire et équipements fantômes
- **Création de campagne** : globale (ajout manuel d'équipements) ou **ciblée par département** (pré-remplie transactionnellement avec les équipements affectés au département, à ses postes ou à ses utilisateurs).
- **Pointage sur le terrain** : marquage des équipements vérifiés (`found`), saisie optionnelle d'une localisation constatée (`foundLocation`, conservée uniquement si différente de la localisation enregistrée) et d'une note.
- **Statuts de ligne** : `VERIFIED`, `OTHER_LOCATION`, `NOT_FOUND`, `UNVERIFIED`.
- **Clôture** : les lignes non pointées à la clôture sont automatiquement comptées comme introuvables.
- **Détection des équipements fantômes (`GET /inventories/ghosts`)** : calcul dynamique identifiant les équipements :
  - introuvables lors de leurs deux dernières campagnes clôturées (`MISSING_TWICE`), ou
  - affectés mais non vérifiés depuis $N$ mois (`NOT_VERIFIED`, par défaut 6 mois).

### 3.6 QR Codes, Scanner et Fiche publique
- **QR Code et fiche publique (`/e/:id` et `GET /public/equipments/:id`)** :
  - Chaque équipement dispose d'une fiche publique accessible **sans authentification** (protégée par un rate-limiter dédié), idéale pour l'identification rapide par scan.
  - Les utilisateurs connectés accèdent depuis cette fiche au lien vers la fiche complète de gestion.
- **Scanner (`/scanner`)** :
  - Lecture par caméra (PC ou mobile via `jsqr`, avec gestion de la lampe torche et messages d'aide en cas de refus ou faible luminosité).
  - Saisie manuelle du numéro d'inventaire ou utilisation d'un lecteur de code-barres USB/Bluetooth (mode clavier).
  - **Mode Inventaire intégré** : permet de sélectionner une campagne en cours et de pointer les équipements à la volée avec retour visuel (feuille de résultat) et sonore/tactile (bip + vibration).
- **Étiquettes et Fiches PDF** :
  - Impression de planches d'étiquettes QR codes (`/etiquettes`, 21 étiquettes par page A4).
  - Export PDF d'une fiche équipement individuelle ou d'une sélection multiple (jusqu'à 100 fiches via `jspdf`).

### 3.7 Import / Export de données
- **Import d'équipements (`POST /equipments/import/preview` et `/equipments/import`)** :
  - Support des fichiers **XLSX** et **CSV**.
  - Étape de prévisualisation avec **correspondance dynamique des colonnes** (mapping) et validation avant import transactionnel « tout ou rien ».
- **Import de catégories (`POST /categories/import`)** : création en masse avec rapport détaillant les catégories créées vs déjà existantes.
- **Export du parc (`GET /equipments/export`)** : export au format **XLSX** ou **CSV** respectant exactement les filtres actifs (statut, catégorie, fournisseur, recherche, dates de création).

### 3.8 Tableau de bord et indicateurs (KPIs)
- Route `GET /dashboard/kpis` calculée à la volée :
  - **Situation du parc** : répartition en groupes disjoints (retiré, à compléter, en maintenance, en panne, en stock, en service).
  - **Valeur du parc (`parkValue`)** : somme des prix d'achat des équipements non retirés (avec décompte séparé des équipements sans prix renseigné).
  - **Top 5 des départements (`topDepartments`)** : les 5 services détenant le plus d'équipements (affectés au service, à ses postes ou à ses utilisateurs).
  - **Compteur d'équipements fantômes** (visible uniquement pour les rôles autorisés à lire les inventaires).

### 3.9 Journal d'audit immuable
- Enregistrement interne automatique de toutes les actions sensibles (authentification, CRUD, affectations, retours, transferts, imports, clôtures d'inventaire, purges).
- **Consultation seule (`GET /audit-logs`)** : aucune route d'écriture, de modification ou de suppression n'est exposée.
- Les entrées conservent `actorName` et `actorId` sans clé étrangère bloquante, permettant au journal de survivre à la suppression d'un utilisateur.

### 3.10 Purge / Vidage sécurisé des listes (`ADMIN`)
- Permet à un administrateur de vider entièrement une liste : équipements, catégories, utilisateurs, départements ou postes (`POST /<ressource>/purge`).
- Exige une **re-vérification du mot de passe administrateur** (protégée par le rate-limiter d'authentification), s'exécute dans une transaction unique, est tracée dans l'audit (`*_LIST_PURGED`) et refuse l'opération en cas de conflits d'intégrité (catégories contenant des équipements, ou utilisateurs/départements/postes ayant des affectations actives).

### 3.11 Interface Frontend, Design System et PWA
- **Deux modes de fonctionnement (`VITE_API_MODE`)** :
  - `api` : connecté au backend réel.
  - `mock` (par défaut) : données fictives déterministes et notifications simulées pour le développement, les tests et le catalogue.
- **Design System complet (`/design` et `/design/mobile`)** :
  - Jetons centralisés dans `frontend/src/styles/tokens.css` (aucune couleur en dur autorisée, vérifié par lint).
  - Thèmes **Clair**, **Sombre** et **Système**, respectant les contrastes **WCAG 2.1 AA**.
- **Expérience Mobile & PWA (Niveau A)** :
  - Responsive adaptatif (cartes sur mobile, tableau compact sur tablette, tableau complet sur grand écran).
  - Barre de navigation basse à 5 emplacements sur mobile (avec bouton **Scanner** central) et gestion des zones sûres (`safe-area-inset`).
  - Installable sur Android, iOS et desktop (`manifest.webmanifest`, `sw.js`), avec page hors-ligne (`/offline.html`) et bannière de mise à jour non intrusive (sans mise en cache des données API pour éviter les données périmées).
- **Écrans spécifiques** :
  - En mode `api`, les écrans **Maintenance** (`/maintenance`) et **Rapports** (`/rapports`) sont masqués (les modules backend dédiés à la maintenance avancée et aux rapports historiques n'étant pas encore implémentés).

---

## 4. Architecture technique

### Backend : Monolithe modulaire (`src/`)
L'API suit une architecture stricte en 3 couches par module (`routes` → `service` → `repository`) :
- **Modules métier** : `auth`, `users`, `organization`, `equipment`, `assignments`, `inventories`, `dashboard`, `audit`, `public-sheet`, `import-export`, `purge`.
- **Frontières strictes** : un module ne peut importer d'un autre module que son `index.ts` (règle vérifiée par ESLint).
- **Inversion de dépendance (`src/shared/ports.ts`)** : les dépendances circulaires (ex. `ActiveAssignmentChecker`, `SessionRevoker`) sont résolues via des interfaces injectées dans `src/app.ts`.
- **Sécurité** : `helmet`, CORS strict, validation systématique des entrées par Zod (`src/shared/validate.ts`), garde `authorize("action")` obligatoire sur chaque route protégée (vérifiée par test automatisé).

### Frontend (`frontend/src/`)
- `api/` : client HTTP avec gestion d'enveloppe, erreurs par champ et rafraîchissement automatique du jeton.
- `session/` : gestion de session et miroir des permissions backend (`src/session/access.ts`).
- `data/providers/` : couche d'abstraction basculant entre données `mock` et appels `api`.
- `components/` : bibliothèque UI réutilisable, graphiques natifs sans dépendance externe (`charts/`), coque responsive (`layout/`).
- `pages/` : un dossier par écran fonctionnel.

---

## 5. Modèle de données (Prisma / PostgreSQL)

Entités principales définies dans `prisma/schema.prisma` :
- **Identité & Accès** : `User`, `RefreshToken`
- **Organisation** : `Department`, `Position`
- **Parc** : `Category`, `Supplier`, `Equipment`
- **Mouvements** : `Assignment`, `Transfer`, `Return`
- **Inventaires** : `Inventory`, `InventoryItem`
- **Traçabilité** : `AuditLog`

---

## 6. Cartographie des écrans et routes

### Routes Frontend principales
| Écran | Route | Accès |
|---|---|---|
| Connexion / Inscription | `/connexion`, `/inscription` | Public |
| Fiche publique QR Code | `/e/:id` | Public |
| Tableau de bord | `/` | Tous rôles connectés |
| Parc d'équipements | `/equipements`, `/equipements/nouveau`, `/equipements/:id`, `/equipements/:id/modifier` | Tous (écriture : `ADMIN`, `RESPONSABLE`) |
| Affectations | `/affectations` | Tous (écriture : `ADMIN`, `RESPONSABLE`) |
| Inventaires & Détail | `/inventaires`, `/inventaires/:id`, `/inventaires/fantomes` | `ADMIN`, `RESPONSABLE`, `AUDITEUR` |
| Scanner QR Code | `/scanner` | Connecté |
| Étiquettes imprimables | `/etiquettes` | Connecté |
| Départements & Postes | `/departements` | Tous (écriture : `ADMIN`) |
| Catégories | `/categories` | `ADMIN` |
| Utilisateurs | `/utilisateurs` | `ADMIN`, `RESPONSABLE` (écriture : `ADMIN`) |
| Journal d'audit | `/audit` | `ADMIN`, `RESPONSABLE`, `AUDITEUR` |
| Paramètres | `/parametres` | Connecté |
| Catalogue Design System | `/design`, `/design/mobile` | Développement / Design |

### Endpoints API principaux
- **Santé** : `GET /health`
- **Auth** : `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `PATCH /auth/password`
- **Utilisateurs** : `GET/POST /users`, `GET /users/me`, `GET/PATCH/DELETE /users/:id`, `POST /users/:id/avatar`
- **Organisation** : CRUD `/departments`, CRUD `/positions`
- **Parc** : CRUD `/equipments`, `POST /equipments/lookup`, `GET /equipments/by-inventory-number/:number`, `PATCH /equipments/status`, CRUD `/categories`, CRUD `/suppliers`
- **Import / Export** : `POST /equipments/import/preview`, `POST /equipments/import`, `POST /categories/import`, `GET /equipments/export`
- **Affectations** : `GET/POST /assignments`, `GET /assignments/active-summary`, `POST /assignments/bulk`, `GET /assignments/:id`, `POST /assignments/:id/transfer`, `POST /assignments/:id/return`
- **Inventaires** : `GET/POST /inventories`, `GET /inventories/ghosts`, `GET /inventories/:id`, `POST /inventories/:id/items`, `PATCH /inventories/:id/items/:itemId`, `POST /inventories/:id/close`
- **Transverse** : `GET /dashboard/kpis`, `GET /audit-logs`, `GET /public/equipments/:id`, `POST /<liste>/purge`

---

## 7. Documentation complémentaire dans le dépôt

- [README.md](README.md) : Guide d'installation locale, bases PostgreSQL, démarrage API + Frontend, tests sur téléphone (ADB / tunnel HTTPS) et commandes de test.
- [frontend/README.md](frontend/README.md) : Documentation technique du frontend, design system, PWA et tests Playwright.
- [frontend/ECRANS.md](frontend/ECRANS.md) : Suivi détaillé écran par écran de la couverture API et des maquettes.
- [docs/stockage.md](docs/stockage.md) : Configuration du stockage de fichiers (local / S3).
- [docs/deploiement.md](docs/deploiement.md) : Procédure de déploiement en production.
