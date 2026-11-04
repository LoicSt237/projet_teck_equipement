# Proposal

## Why

L'application de gestion d'équipements existe aujourd'hui sous forme de 6 microservices derrière un gateway (dépôt `projet_gestion_equipement`). Cette architecture est difficile à déployer et à maintenir pour ce projet : 6 bases PostgreSQL, un bus RabbitMQ, des appels HTTP internes protégés par un secret partagé, et un déploiement Render qui reconstitue un monolithe avec un script bash (RabbitMQ y est d'ailleurs absent, donc audit et KPI y sont probablement inopérants). Elle a aussi produit des défauts de fond : deux modèles d'utilisateur (`Credential` et `User`) sans lien fiable, des contrôles de rôle absents côté serveur, des dépendances circulaires cachées derrière du HTTP.

Ce changement lance le **nouveau projet** (dépôt séparé) : un backend unique, modulaire, en architecture en couches, qui reprend toutes les fonctionnalités métier, est vérifiable par une collection Postman exécutée en CI, et se déploie simplement sur Render. Il couvre la conception, le développement, les tests d'API et le déploiement du backend. Le frontend (structure en `features/` et nouvelle direction visuelle) fera l'objet de changements distincts.

## What Changes

- Une **API Express unique** (TypeScript) organisée en modules par domaine sous un seul `src/`, chaque module suivant les couches routes/contrôleur → service → repository. Un module n'appelle un autre que par son service.
- **Un seul schéma Prisma et une seule base PostgreSQL**. Les 6 bases, le gateway, RabbitMQ, les routes `/internal/*` et `INTERNAL_SERVICE_TOKEN` disparaissent.
- **Un seul modèle `User`** qui porte à la fois le compte (identifiants, rôle, état actif) et le profil. Le bug de désynchronisation entre `Credential` et `User` n'existe plus.
- **Autorisation côté serveur dès le départ** : une matrice rôles/actions unique (`ADMIN`, `RESPONSABLE`, `AUDITEUR`, `EMPLOYE`) appliquée par un middleware, sur chaque route protégée.
- **KPI du tableau de bord calculés par agrégation SQL** à la lecture, sans table de compteurs ni événements.
- **Journal d'audit** alimenté par des appels de service internes (même processus), sans bus de messages.
- **BREAKING (par rapport à l'ancien projet) — suppression des purges** : aucun endpoint `/purge`.
- **BREAKING — inscription publique** : `POST /auth/register` crée toujours un compte `EMPLOYE` ; un rôle supérieur n'est attribuable que par un `ADMIN`.
- **Tests d'API** : une collection Postman couvrant chaque capacité, exécutée par Newman en local et en CI contre une base de test.
- **Déploiement Render** : `Dockerfile`, `render.yaml` (Web Service et base PostgreSQL Render), migrations Prisma au démarrage, `/health`, variables d'environnement obligatoires (le service refuse de démarrer sans `JWT_SECRET`).

## Capabilities

### New Capabilities

- `platform-foundation`: socle transverse de l'API — format de réponse et d'erreur uniforme, validation des entrées, pagination et tri, configuration par variables d'environnement, limitation de débit, endpoint de santé.
- `authentication`: inscription, connexion, rafraîchissement et révocation des jetons, vérification du mot de passe, réponse identique pour identifiant inconnu, mauvais mot de passe et compte désactivé.
- `user-management`: comptes et profils unifiés — création par un administrateur, profil `me`, avatar, changement de rôle, désactivation/réactivation avec révocation des sessions, suppression, garde « dernier administrateur ».
- `access-control`: matrice rôles/actions appliquée côté serveur sur toutes les routes protégées, y compris la règle « propriétaire ou administrateur ».
- `organization-structure`: départements et postes (CRUD), règles de suppression et rattachement des utilisateurs.
- `equipment-catalog`: équipements, catégories et fournisseurs — CRUD, statut et état de fonctionnement distincts, dates de mise en service et de retrait, image, transfert.
- `equipment-assignment`: affectation simple et groupée, une seule affectation active par équipement, transfert, retour, résumé des affectations actives (reprend et corrige la spec de l'ancien projet).
- `equipment-import-export`: import par fichier avec prévisualisation et mapping de colonnes, import de catégories, export (reprend la spec de l'ancien projet).
- `inventory-campaigns`: campagnes d'inventaire, pointage des équipements trouvés ou manquants, clôture.
- `equipment-dashboard`: indicateurs du tableau de bord calculés par agrégation (reprend la spec de l'ancien projet, sans événements ni vues matérialisées).
- `audit-trail`: enregistrement des actions sensibles et consultation filtrée du journal.
- `equipment-public-sheet`: fiche publique en lecture seule d'un équipement, accessible sans connexion, avec champs exposés et masqués. La génération graphique du QR code relève du frontend.
- `cloud-deployment`: déploiement de l'API sur Render avec une base PostgreSQL managée par Render, migrations automatiques, secrets obligatoires, CORS restreint, stockage des fichiers téléversés compatible avec un disque éphémère.

### Modified Capabilities

<!-- Aucune : le nouveau dépôt ne contient encore aucune spec. Les trois capacités reprises de l'ancien projet sont créées ici comme nouvelles. -->

## Impact

- **Nouveau code** dans `D:\projet\projet_teck_equipement` : `src/` (modules, partagé, `app.ts`, `server.ts`), `prisma/schema.prisma` et migrations, `tests/postman/` (collection, environnements), `Dockerfile`, `render.yaml`, workflow CI GitHub Actions.
- **Aucune modification** de l'ancien dépôt, qui reste la référence en lecture seule.
- **Données** : le nouveau projet repart d'une base vide (aucune migration de données de production n'est prévue) ; un script d'amorçage crée le premier administrateur.
- **Dépendances externes** : compte Render (Web Service et PostgreSQL) et stockage objet compatible S3 (par exemple Cloudflare R2) pour les fichiers téléversés, le disque de Render étant éphémère.
- **Hors périmètre** : frontend (structure `features/` et redesign visuel), génération des QR codes, interface de sauvegarde.
- **Risque connu** : les quotas des plans gratuits sont à vérifier au moment du déploiement : mise en veille du Web Service Render, durée de vie et taille de la base PostgreSQL gratuite de Render.
