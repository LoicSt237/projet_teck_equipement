import { randomUUID } from "crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { FileStorage, StoredFileInput } from "./file-storage";

/** Sous-ensemble du client S3 utilisé ici (permet un double de test). */
export interface S3Like {
  send(command: PutObjectCommand | DeleteObjectCommand): Promise<unknown>;
}

export interface S3StorageOptions {
  bucket: string;
  /** Base publique du bucket (domaine R2 public, CDN Supabase...). */
  publicBaseUrl: string;
  client: S3Like;
}

/** Stockage objet compatible S3 (R2, Supabase Storage, MinIO...). Les fichiers survivent aux redéploiements. */
export class S3FileStorage implements FileStorage {
  constructor(private readonly options: S3StorageOptions) {}

  async save({ folder, buffer, contentType, extension }: StoredFileInput) {
    const key = `${folder}/${randomUUID()}.${extension}`;
    await this.options.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    return key;
  }

  url(key: string) {
    return `${this.options.publicBaseUrl.replace(/\/$/, "")}/${key}`;
  }

  async delete(key: string) {
    // La suppression d'une clé absente réussit côté S3 : comportement idempotent.
    await this.options.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }));
  }
}

export interface S3Config {
  S3_ENDPOINT?: string;
  S3_REGION: string;
  S3_BUCKET?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  S3_PUBLIC_BASE_URL?: string;
}

/** Construit le stockage S3 réel à partir de la configuration ; exige les variables nécessaires. */
export function createS3Storage(config: S3Config): S3FileStorage {
  const missing = (["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_BASE_URL"] as const).filter(
    (k) => !config[k],
  );
  if (missing.length) throw new Error(`Configuration S3 incomplète : ${missing.join(", ")}`);
  const client = new S3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(config.S3_ENDPOINT),
    credentials: { accessKeyId: config.S3_ACCESS_KEY_ID!, secretAccessKey: config.S3_SECRET_ACCESS_KEY! },
  });
  return new S3FileStorage({ bucket: config.S3_BUCKET!, publicBaseUrl: config.S3_PUBLIC_BASE_URL!, client });
}
