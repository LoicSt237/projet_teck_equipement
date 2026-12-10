# Tasks

## 1. Backend : vidage des listes

- [x] 1.1 Ajouter la permission `list:purge` (ADMIN) à `permissions.ts` et au miroir frontend ; vérifier par le test de parité
- [x] 1.2 Écrire le module de vidage (vérification du mot de passe, transaction, audit `<LISTE>_LIST_PURGED`, limiteur de débit) et les cinq routes `POST /…/purge` ; vérifier par tests unitaires : mot de passe faux (401), rôle insuffisant (403), corps invalide (400)
- [x] 1.3 Implémenter les règles de chaque vidage (équipements avec historique, catégories refusées s'il reste des équipements, utilisateurs hors ADMIN et hors compte connecté, départements et postes) ; vérifier par tests d'intégration sur la vraie base : chaque refus 409 avec son chiffre, aucun reste en base après succès, aucune suppression en cas de refus, entrée d'audit sans mot de passe
- [x] 1.4 Compléter la collection Postman et lancer `npm run test:api` ; documenter les routes dans le README

## 2. Frontend : socle commun

- [x] 2.1 Ajouter l'envoi multipart au client HTTP (`postForm`) ; vérifier par test (fichier et champ `mapping` transmis, pas de `Content-Type` forcé, erreurs normalisées)
- [x] 2.2 Créer le dialogue partagé de confirmation par mot de passe et le hook de vidage ; vérifier : mot de passe vide refusé, double clic = une requête, 401 sous le champ avec focus, 409 expliqué, simulation en mode mock
- [x] 2.3 Porter `importMapping.ts` de l'ancien projet avec ses tests (validation du fichier, correspondance des colonnes, erreurs par ligne) ; vérifier que les tests repris passent

## 3. Frontend : import

- [x] 3.1 Dialogue d'import des équipements en trois étapes branché sur l'aperçu et l'import ; vérifier : fichier invalide sans appel réseau, correspondance envoyée, lignes en erreur listées, liste relue après succès, bouton masqué sans droit
- [x] 3.2 Dialogue d'import des catégories ; vérifier le rapport (créées / existantes) et le refus 400
- [x] 3.3 Comportement en mode mock (aperçu et résultat simulés) ; vérifier qu'aucune requête réseau ne part

## 4. Frontend : écran Catégories et boutons « Vider la liste »

- [x] 4.1 Créer `/categories` (liste, recherche, pagination, création, modification, suppression avec explication du 409), l'ajouter à la navigation, à `access.ts` et aux routes ; vérifier : doublon sous le champ, suppression refusée, page introuvable pour les autres rôles
- [x] 4.2 Ajouter « Vider la liste » aux écrans Équipements, Catégories, Utilisateurs et Départements (départements et postes) avec description de la portée ; vérifier le bouton masqué hors ADMIN, le succès (liste relue, nombre annoncé) et chaque refus
- [x] 4.3 Ajouter l'écran Catégories aux contrôles de débordement et d'accessibilité (mock et api)

## 5. Vérifications d'ensemble

- [x] 5.1 Étendre les tests e2e contre l'API réelle : import d'un petit fichier d'équipements, vidage refusé puis accepté (sur la base de test), vidage invisible pour un responsable ; vérifier qu'ils passent
- [x] 5.2 Repasser lint, typecheck, tests unitaires et d'intégration, build, e2e mock et api ; mettre à jour `frontend/ECRANS.md` et le README ; contrôle manuel dans le navigateur contre l'API locale
