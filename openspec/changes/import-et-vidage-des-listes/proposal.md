## Why

L'ancien projet permettait d'importer des équipements et des catégories depuis un fichier CSV/Excel et de « Vider la liste » (équipements, catégories, utilisateurs, départements, postes) après confirmation par mot de passe administrateur. Le nouveau frontend, désormais branché sur l'API, n'a ni ces fonctions ni l'écran Catégories ; les routes d'import existent côté API mais aucun écran ne les utilise, et il n'existe aucune route de vidage.

## What Changes

- **Backend** : cinq routes `POST /equipments/purge`, `/categories/purge`, `/users/purge`, `/departments/purge`, `/positions/purge`, réservées à l'ADMIN, qui exigent le mot de passe de l'administrateur connecté, répondent `{ deletedCount }` et sont tracées dans l'audit.
- **Frontend, Équipements** : bouton « Importer » (dialogue en trois étapes : fichier, correspondance des colonnes avec aperçu, résultat) branché sur `POST /equipments/import/preview` et `/equipments/import` ; bouton « Vider la liste ».
- **Frontend, nouvel écran Catégories** (`/categories`, ADMIN) : liste, création, modification, suppression, import CSV/Excel (`POST /categories/import`), « Vider la liste ».
- **Frontend, Utilisateurs et Départements** : bouton « Vider la liste » (les postes, gérés dans l'écran Départements, ont le leur).
- Dialogue commun de confirmation par mot de passe pour tous les vidages.
- Boutons visibles seulement pour les rôles autorisés ; en mode `mock`, simulation comme les autres actions.
- **Écart voulu avec l'ancien projet** : le vidage des utilisateurs, des départements et des postes est refusé tant que des affectations actives les visent (l'ancien projet laissait des affectations orphelines).
- Hors périmètre : import des utilisateurs, départements ou postes ; export des catégories ; écran Postes distinct ; annulation d'un vidage.

## Capabilities

### New Capabilities

- `list-purge`: vidage d'une liste entière par l'administrateur (routes, confirmation par mot de passe, règles de refus, audit) et son dialogue de confirmation.
- `spreadsheet-import-screens`: dialogues d'import de fichiers CSV/Excel pour les équipements (aperçu et correspondance des colonnes) et les catégories.
- `categories-screen`: écran de gestion des catégories (liste, formulaire, suppression, accès réservé).

### Modified Capabilities

<!-- Aucune spec principale existante ne couvre ces comportements. -->

## Impact

- Code : `src/modules/{equipment,users,organization,import-export,auth}` (routes, services, dépôts), `frontend/src/pages/{equipments,categories,users,departments}`, composant de dialogue partagé, `access.ts`, navigation, `resources.ts`.
- API : cinq nouvelles routes ; collection Postman à compléter.
- Données : opérations destructrices et irréversibles ; protégées par mot de passe, droit ADMIN et audit.
- Tests : unitaires, intégration (contraintes de clés étrangères), Newman, tests frontend `api`, e2e contre l'API réelle.
