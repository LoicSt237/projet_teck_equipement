# Tasks

## 1. Socle du projet et outillage

- [x] 1.1 Initialiser `package.json` (TypeScript, Express 5, Prisma, Zod, bcrypt, jsonwebtoken, helmet, cors, express-rate-limit, multer) et `tsconfig.json` ; vérifier que `npm install` et `npm run build` réussissent sur un `src/` minimal
- [x] 1.2 Configurer ESLint avec la règle de frontières de modules (D1) et Vitest ; vérifier que `npm run lint` et `npm test` s'exécutent et qu'un import interdit d'un repository étranger fait échouer le lint
- [x] 1.3 Créer un `.env.example` (`DATABASE_URL`, `SHADOW_DATABASE_URL` et `TEST_DATABASE_URL` séparées) et `docker-compose.dev.yml` pour un PostgreSQL local ; vérifier que ces URL se connectent à leur base
- [x] 1.4 Écrire le `README.md` (démarrage local, scripts, structure des modules) et vérifier que les commandes documentées fonctionnent telles quelles

## 2. Fondations de la plateforme (`platform-foundation`)

- [x] 2.1 Implémenter la configuration validée par Zod sans valeur de repli pour `JWT_SECRET` et `DATABASE_URL` ; test unitaire : le démarrage échoue avec un message nommant la variable manquante
- [x] 2.2 Implémenter `AppError`, le gestionnaire d'erreurs (format de réponse, 500 opaque, 404 `ROUTE_NOT_FOUND`) et le middleware de validation Zod ; tests unitaires des trois cas
- [x] 2.3 Implémenter la pagination/tri partagés avec limite maximale ; test unitaire de bornes (`page`, `limit` excessif)
- [x] 2.4 Implémenter les limiteurs de débit (global, authentification, public) et `trust proxy` configurable ; test : dépassement de limite renvoie 429
- [x] 2.5 Implémenter `GET /health` interrogeant la base (200 / 503) et l'arrêt propre du serveur ; test d'intégration des deux états
- [x] 2.6 Créer le dossier `tests/postman/` avec la collection racine (variables, dossier « setup ») et exécuter `newman` localement sur `/health` et une route inconnue

## 3. Modèle de données et migrations

- [x] 3.1 Écrire `prisma/schema.prisma` unique (User, RefreshToken, Department, Position, Category, Supplier, Equipment, Assignment, Transfer, Return, Inventory, InventoryItem, AuditLog) avec index sur `Equipment.status`, `Equipment.categoryId`, `Assignment.status` ; vérifier que `prisma validate` et `prisma migrate dev` réussissent
- [x] 3.2 Ajouter la migration SQL de l'index unique partiel `Assignment(equipmentId) WHERE status='ACTIVE'` ; test : l'insertion d'une seconde affectation active du même équipement échoue
- [x] 3.3 Créer le client Prisma unique et le script d'amorçage idempotent du premier administrateur ; vérifier qu'une double exécution laisse un seul administrateur

## 4. Authentification et comptes (`authentication`, `user-management`, `access-control`)

- [x] 4.1 Implémenter la table de permissions, les middlewares `authenticate`, `authorize(action)` et « propriétaire ou administrateur » ; tests unitaires 401/403 par rôle
- [x] 4.2 Ajouter le test de couverture des gardes : parcourir les routes enregistrées et échouer si une route non publique n'a pas de `authorize`
- [x] 4.3 Implémenter le module `auth` (inscription forcée en `EMPLOYE`, connexion indistincte, refresh, logout, vérification du mot de passe) ; tests unitaires et dossier Postman « auth » (inscription avec `role: ADMIN`, connexion d'un compte désactivé, refresh révoqué)
- [x] 4.4 Implémenter le module `users` (création admin, `me`, profil, rôle, désactivation avec révocation des jetons, réactivation, suppression, garde dernier administrateur, liste filtrable) ; tests unitaires et dossier Postman « users »
- [x] 4.5 Implémenter l'interface `FileStorage` (disque local) et l'upload d'avatar avec vérification de signature binaire ; test : un faux fichier image est refusé
- [x] 4.6 Compléter les environnements Postman avec un jeton par rôle (admin, responsable, auditeur, employé) obtenu dans le dossier « setup » ; vérifier que `newman` passe sur « auth » et « users »

## 5. Structure organisationnelle (`organization-structure`)

- [x] 5.1 Implémenter le module `organization` (départements, postes, unicité, rattachement cohérent poste/département) ; tests unitaires des conflits
- [x] 5.2 Implémenter les suppressions avec l'interface `ActiveAssignmentChecker` (refus si affectations actives, détachement des utilisateurs sinon) ; test unitaire avec un vérificateur simulé
- [x] 5.3 Ajouter le dossier Postman « organization » (CRUD, doublons, écriture refusée à un non-administrateur) et vérifier son exécution

## 6. Catalogue d'équipements (`equipment-catalog`)

- [x] 6.1 Implémenter les catégories (unicité insensible à la casse, 404, 409 avec décompte, écriture réservée aux administrateurs) ; tests unitaires
- [x] 6.2 Implémenter les fournisseurs et les équipements (statuts, état, cohérence des dates, filtres, lookup en lot, statut par lot, suppression refusée si affecté) ; tests unitaires
- [x] 6.3 Implémenter l'image d'équipement via `FileStorage` avec vérification de signature ; test : faux fichier refusé
- [x] 6.4 Ajouter le dossier Postman « equipment » (création, doublon de série, dates incohérentes, rôle `EMPLOYE` refusé, filtres) et vérifier son exécution

## 7. Affectations (`equipment-assignment`)

- [x] 7.1 Implémenter l'affectation unitaire et groupée en transaction unique avec refus détaillé ; test d'intégration : lot avec un équipement indisponible n'en modifie aucun
- [x] 7.2 Implémenter transfert, retour (règles `GOOD` / `DAMAGED` / `LOST`), détail, liste enrichie et résumé des actives ; tests unitaires
- [x] 7.3 Brancher `ActiveAssignmentChecker` dans les modules `users`, `organization` et `equipment` à la composition de `app.ts` ; test d'intégration : suppression d'un utilisateur affecté refusée
- [x] 7.4 Ajouter le dossier Postman « assignments » (affectation, concurrence simulée, lot refusé, transfert, retour, rôles) et vérifier son exécution

## 8. Import et export (`equipment-import-export`)

- [x] 8.1 Implémenter le lecteur CSV/Excel avec détection d'en-tête, lignes ignorées et arrêt à « LISTE DES VALEURS » ; tests unitaires avec un fichier d'exemple reprenant la structure de l'inventaire réel
- [x] 8.2 Implémenter le mapper (alias, quantité N, montants FCFA, code-barres, notes multiples, nom de repli) ; tests unitaires par règle
- [x] 8.3 Implémenter aperçu, import tout ou rien et affectation automatique du bénéficiaire avec rapport ; tests d'intégration (bénéficiaire reconnu, ambigu, inconnu)
- [x] 8.4 Implémenter l'import de catégories et l'export filtré ; tests unitaires
- [x] 8.5 Ajouter le dossier Postman « import-export » avec fichiers de test et vérifier son exécution

## 9. Inventaires, tableau de bord, audit, fiche publique

- [x] 9.1 Implémenter `inventories` (création, ajout, pointage, clôture, refus après clôture, détail avec totaux) ; tests unitaires et dossier Postman « inventories »
- [x] 9.2 Implémenter `dashboard` par agrégation SQL et vérifier la cohérence après affectation et retour ; dossier Postman « dashboard » avec base vide et cas après opération
- [x] 9.3 Implémenter `audit` (enregistrement tolérant à l'échec, consultation filtrée, aucune écriture HTTP, aucune donnée fictive) et l'appeler depuis les modules concernés ; tests unitaires et dossier Postman « audit » (rôles, `POST /audit-logs` renvoie 404)
- [x] 9.4 Implémenter `public-sheet` (champs exposés/masqués, 404 indistinct, limite de débit) ; dossier Postman « public-sheet » vérifiant l'absence de prix, notes et fournisseur

## 10. Intégration continue et déploiement Render (`cloud-deployment`)

- [ ] 10.1 Écrire le `Dockerfile` multi-étapes et le script de démarrage (`prisma migrate deploy` puis serveur) ; vérifier que l'image se construit et démarre localement avec `/health` à 200
- [x] 10.2 Implémenter le `FileStorage` objet compatible S3 et sa configuration par variables ; test d'intégration avec un émulateur ou un double, et documentation de la configuration
- [ ] 10.3 Écrire le workflow GitHub Actions (lint, build, tests unitaires, PostgreSQL de service, migrations, amorçage, Newman) ; vérifier qu'une requête Postman volontairement cassée fait échouer le workflow
- [ ] 10.4 Écrire `render.yaml` (Web Service Docker et base PostgreSQL Render, `DATABASE_URL` issue de la base, `JWT_SECRET` généré, `CORS_ORIGIN`, `trust proxy`, `autoDeploy` conditionné aux checks) ; vérifier le Blueprint en le validant dans Render
- [ ] 10.5 Déployer sur Render via le Blueprint, exécuter l'amorçage du premier administrateur et lancer la collection Postman contre l'URL publique ; vérifier que tous les dossiers passent et que le redémarrage conserve une image téléversée
- [ ] 10.6 Documenter le déploiement et l'exploitation dans `docs/deploiement.md` (Blueprint Render, variables, amorçage, limites du plan gratuit) et vérifier que les étapes documentées reproduisent le déploiement

## Workflow follow-up

- Revue des specs et de la matrice d'accès (décision D13) avant d'appliquer le changement.
- Archiver le changement une fois la collection Postman verte en production.
- Ouvrir ensuite les changements frontend (structure `features/` et redesign visuel).
