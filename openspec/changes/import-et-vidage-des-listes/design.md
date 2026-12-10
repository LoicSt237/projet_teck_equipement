# Design

## Context

Voir `proposal.md` pour la motivation. État observé :

- Backend : `POST /equipments/import/preview`, `POST /equipments/import` (permission `equipment:import`, ADMIN et RESPONSABLE) et `POST /categories/import` (`category:write`, ADMIN) existent dans `import-export`, avec `spreadsheetUpload()` (fichier et `mapping` en multipart). Le CRUD des catégories existe (`GET/POST/PATCH/DELETE /categories`). `POST /auth/verify-password` existe, mais aucune route de vidage.
- Clés étrangères : `Assignment.equipmentId`, `Transfer.fromAssignment/toAssignment/toUser`, `Return.assignment`, `InventoryItem.equipmentId` et `Equipment.categoryId` sont en `Restrict` ; `Assignment.assigneeId` est polymorphe **sans** clé étrangère (une suppression d'utilisateur, de département ou de poste laisserait une affectation orpheline) ; `User.departmentId/positionId` sont en `SetNull`, `Position.departmentId` en `Cascade`.
- Frontend : pas d'écran Catégories ; `access.ts` déclare droits et écrans ; l'ancien projet (`projet_gestion_equipement/frontend`) fournit la référence visuelle et fonctionnelle (`ImportEquipmentsModal`, `ImportCategoriesModal`, `ConfirmPasswordPurgeModal`, `importMapping.ts`).

## Goals / Non-Goals

**Goals:**
- Reprendre le comportement de l'ancien projet pour l'import et le vidage, sans laisser de données incohérentes.
- Un seul dialogue de confirmation par mot de passe pour les cinq vidages.

**Non-Goals:**
- Pas d'annulation ni de corbeille ; pas de vidage planifié ; pas d'import d'autres listes.

## Decisions

1. **Vérification du mot de passe côté serveur, dans la route de vidage** (pas d'appel séparé à `verify-password` côté client) : un seul aller-retour, impossible de contourner la confirmation en appelant directement la route. Un mot de passe faux répond 401 `INVALID_PASSWORD` ; le limiteur de débit des routes d'authentification s'applique. *Alternative écartée* : jeton de confirmation à durée courte, plus complexe sans bénéfice ici.
2. **Un module `purge` dédié** (service + dépôt, routes montées par chaque module propriétaire de la liste, permission unique `list:purge` réservée à ADMIN) plutôt que cinq méthodes dispersées : une seule manière d'écrire l'audit (`<LISTE>_LIST_PURGED`, métadonnée `deletedCount`) et de vérifier le mot de passe. La permission est ajoutée à `permissions.ts` et au test de parité du frontend.
3. **Vidage dans une transaction**, dans l'ordre des dépendances : équipements = retours, transferts, lignes d'inventaire, affectations, puis équipements ; utilisateurs = refus 409 si une affectation active (type USER) vise un utilisateur visé, puis jetons, transferts et retours liés, puis utilisateurs ; départements/postes = refus 409 si affectation active (type DEPARTMENT/POSITION), puis suppression (les utilisateurs sont détachés par `SetNull`). Les affectations terminées (historique) des utilisateurs, départements et postes supprimés restent, sans clé étrangère, avec leur nom enregistré ; à vérifier au moment de l'implémentation et signaler si l'affichage de l'historique en dépend.
4. **Écart avec l'ancien projet** : refus plutôt que suppression silencieuse quand des affectations actives visent les utilisateurs, départements ou postes à vider (déjà la règle de suppression unitaire d'un département). Le vidage des équipements, lui, supprime les affectations, comme avant.
5. **Frontend** : dialogue partagé `ConfirmPasswordDialog` (composant `Modal` existant, `PasswordInput`, `useMutation`, `apiErrorToSubmitResult`) ; hook `usePurge(listKey)` qui appelle la route, invalide les ressources de la liste et renvoie le refus structuré. Dialogue d'import porté depuis l'ancien projet : la logique pure (`importMapping.ts`) est reprise telle quelle avec ses tests, l'interface est refaite avec les composants du design system. Les envois de fichiers passent par un `postForm` ajouté au client HTTP (multipart, sans `Content-Type` forcé).
6. **Écran Catégories** : même structure que Départements (cartes/tableau, `DataTable`, dialogue de formulaire, suppression avec explication du 409), droits `category:write` pour les actions et `ADMIN` pour l'écran, entrée de menu après Départements.
7. **Mode mock** : les dialogues fonctionnent sur des données simulées avec `useSimulated()` ; le fichier n'est pas lu par un serveur, l'aperçu est un exemple fixe.

## Risks / Trade-offs

- **Irréversible** : atténué par mot de passe, rôle ADMIN, audit, texte explicite du dialogue (nombre d'éléments concernés affiché avant confirmation quand l'API le fournit par la liste).
- **Historique orphelin** après vidage d'utilisateurs/départements : accepté pour les affectations terminées, car l'API affiche déjà un nom conservé dans les lignes d'affectation ; à vérifier par un test d'intégration.
- **Limiteur de débit** : un administrateur qui se trompe plusieurs fois de mot de passe est temporairement bloqué ; assumé (protège contre le devinage depuis une session volée).
- **Fichiers volumineux** : l'import reste plafonné à 5 Mo côté client et par la configuration de l'API.
