# Stockage des fichiers téléversés

Les images (avatars, équipements) passent par l'interface `FileStorage` (`src/shared/storage/`).
Le choix du fournisseur est une affaire de configuration, pas de code.

| `STORAGE_DRIVER` | Usage | Persistance |
|---|---|---|
| `local` | développement, tests | disque local (`UPLOAD_DIR`), servi sous `/uploads` |
| `s3` | production | stockage objet compatible S3 |

Sur Render (plan gratuit), le disque est **éphémère** : sans `STORAGE_DRIVER=s3`, les images disparaissent à
chaque redéploiement ou redémarrage.

## Variables du mode `s3`

| Variable | Rôle |
|---|---|
| `S3_BUCKET` | nom du bucket (obligatoire) |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | identifiants d'accès (obligatoires) |
| `S3_PUBLIC_BASE_URL` | base publique des fichiers, sans `/` final (obligatoire) |
| `S3_ENDPOINT` | endpoint du fournisseur (vide pour AWS) |
| `S3_REGION` | région (`auto` pour Cloudflare R2) |

Au démarrage, l'application échoue en nommant les variables S3 manquantes.

## Exemples

**Cloudflare R2** : `S3_ENDPOINT=https://<compte>.r2.cloudflarestorage.com`, `S3_REGION=auto`,
`S3_PUBLIC_BASE_URL=https://pub-<id>.r2.dev` (ou domaine personnalisé).

**Supabase Storage** : `S3_ENDPOINT=https://<projet>.supabase.co/storage/v1/s3`, région du projet,
bucket public, `S3_PUBLIC_BASE_URL=https://<projet>.supabase.co/storage/v1/object/public/<bucket>`.

Les clés enregistrées en base sont de la forme `avatars/<uuid>.png` ; l'URL publique est reconstruite à la
lecture à partir de `S3_PUBLIC_BASE_URL`, ce qui permet de changer de domaine sans migration.
