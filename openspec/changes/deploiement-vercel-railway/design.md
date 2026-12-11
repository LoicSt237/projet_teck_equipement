# Design

## Context

Le dépôt contient déjà tout le nécessaire pour une API conteneurisée : un [Dockerfile](../Dockerfile) racine multi-étapes, [scripts/start.sh](../scripts/start.sh) (`prisma migrate deploy` puis `node dist/server.js`) et un endpoint `/health`. Côté frontend, [frontend/vercel.json](../frontend/vercel.json) implémente déjà le routage SPA et les en-têtes PWA. La CI GitHub Actions ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) couvre lint, types, build, tests unitaires, intégration, Newman et E2E.

Le plan précédent ciblait Cloud Run ; il est abandonné (voir `proposal.md - Why`). Voir aussi [render.yaml](../render.yaml) et [docs/deploiement.md](../docs/deploiement.md), qui décrivent une cible Render désormais obsolète.

## Goals / Non-Goals

**Goals:**
- Décrire une cible reproductible **frontend Vercel + backend Railway**, déployée depuis GitHub.
- Réutiliser sans modification le `Dockerfile`, `scripts/start.sh` et `frontend/vercel.json`.
- Garantir la parité de comportement PWA/sécurité avec la configuration nginx existante.
- Aligner la documentation et la CI sur la nouvelle cible, en supprimant les restes Cloud Run.

**Non-Goals:**
- Modifier le code métier de l'API ou du frontend.
- Provisionner l'infrastructure par IaC (Terraform/Pulumi).
- Héberger PostgreSQL dans le conteneur applicatif.
- Mettre en place un stockage de fichiers persistant sur disque Railway (le disque reste éphémère).

## Decisions

1. **Frontend sur Vercel via l'intégration Git GitHub**
   - *Choix* : connecter le dépôt dans Vercel, *Root Directory* `frontend`, build `npm run build`, output `dist`. Variables `VITE_API_MODE=api` et `VITE_API_URL=https://<api-railway>`.
   - *Rationale* : un service worker ne contrôle que sa propre origine ; `frontend/vercel.json` couvre déjà SPA + PWA + caméra.
   - *Alternative écartée* : servir le frontend depuis `frontend/Dockerfile` — inutile et plus coûteux qu'un hébergement statique optimisé.

2. **Backend sur Railway depuis le `Dockerfile` racine**
   - *Choix* : service Railway connecté au dépôt GitHub, *Root Directory* `/`, build Docker détecté automatiquement. `PORT` est injectée par Railway ; `scripts/start.sh` applique les migrations avant d'ouvrir le port.
   - *Rationale* : aucune modification d'image ; le conteneur est déjà conforme (utilisateur non-root `node`, `/health`, port dynamique).
   - *Alternative écartée* : Nixpacks sans Dockerfile — perdrait la contrôle de `start.sh` et de `prisma migrate deploy`.

3. **PostgreSQL via le plugin Railway**
   - *Choix* : ajouter la base PostgreSQL Railway et exposer `${{teck-equipement-db.DATABASE_URL}}` au service ; viser une URL avec `sslmode=require`.
   - *Rationale* : base managée dans le même projet que l'API, sans provisionnement externe.
   - *Alternative écartée* : Neon/Supabase — possible, mais ajoute un fournisseur et des credentials supplémentaires.

4. **Stockage objet S3 (`STORAGE_DRIVER=s3`)**
   - *Choix* : bucket compatible S3 (Cloudflare R2, etc.) + variables `S3_*`.
   - *Rationale* : le disque du conteneur Railway est éphémère ; les images doivent survivre aux redéploiements.
   - *Alternative écartée* : volumes Railway — non partagés entre instances, inadaptés au redimensionnement.

5. **Déploiement continu piloté par GitHub**
   - *Choix* : auto-deploy Railway et Vercel sur `main`, gardé par la CI via la protection de branche et l'option « Wait for CI » de Railway (si disponible).
   - *Rationale* : un seul `git push` déclenche build et déploiement des deux services.
   - *Alternative écartée* : workflows GitHub Actions dédiés (`railway up`, `vercel deploy`) — redondants avec les intégrations natives et ajoutent des secrets.

6. **Retrait des artefacts Cloud Run**
   - *Choix* : supprimer `.github/workflows/deploy-cloud-run.yml`, retirer la section Cloud Run de `docs/deploiement.md`, mettre à jour le commentaire d'en-tête de `ci.yml`.
   - *Rationale* : éviter une documentation et un pipeline trompeurs.

7. **Ordre de première mise en ligne**
   - *Choix* : (1) Railway API → URL HTTPS ; (2) Vercel avec `VITE_API_URL` = URL Railway ; (3) `CORS_ORIGIN` sur Railway = URL Vercel exacte.
   - *Rationale* : `VITE_API_URL` est figée au build Vite.

## Risks / Trade-offs

- **Tarification Railway** : plus de plan gratuit permanent (crédit d'essai puis plan payant) → Mitigation : surveiller la consommation, limiter les instances, ou choisir le plan minimal.
- **`VITE_API_URL` figée au build** → Mitigation : déployer Railway d'abord, puis Vercel, toute modification impose un rebuild Vercel.
- **Disque éphémère** → Mitigation : `STORAGE_DRIVER=s3` obligatoire ; sinon images perdues au redéploiement.
- **CORS désynchronisé** → Mitigation : `CORS_ORIGIN` = origine finale Vercel exacte (schéma + domaine, sans `/` final), puis redéploiement Railway.
- **Mise en veille / démarrage à froid** → Mitigation : accepter la latence du premier appel ou maintenir le service éveillé.
- **CI non bloquante côté Railway** → Mitigation : protection de branche GitHub + « Wait for CI » ; sinon un commit rouge peut être déployé.

## Migration Plan

1. Créer le projet Railway, y ajouter PostgreSQL et le service API depuis GitHub ; renseigner les variables d'environnement.
2. Déployer, vérifier `GET /health` = `200`, amorcer le premier administrateur (`npm run db:bootstrap:prod`).
3. Connecter le dépôt dans Vercel (`frontend`), définir `VITE_API_MODE` et `VITE_API_URL`, déployer.
4. Mettre `CORS_ORIGIN` = URL Vercel sur Railway, redéployer, vérifier un appel authentifié.
5. Supprimer `deploy-cloud-run.yml`, mettre à jour `docs/deploiement.md` et le commentaire de `ci.yml`.
6. *Rollback* : redéployer le commit précédent depuis Railway/Vercel ; les migrations restant additives, un retour arrière n'exige pas de rollback de base.

## Open Questions

<!-- Aucune : les décisions ci-dessus couvrent le périmètre du changement. -->
