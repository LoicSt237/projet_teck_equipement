import type { Config } from "../../config";
import type { FileStorage } from "./file-storage";
import { LocalFileStorage } from "./local-storage";
import { createS3Storage } from "./s3-storage";

/** Choisit l'implémentation de `FileStorage` d'après la configuration (D9) : disque local ou stockage objet S3. */
export function createStorage(config: Config): FileStorage {
  if (config.STORAGE_DRIVER === "s3") return createS3Storage(config);
  return new LocalFileStorage(config.UPLOAD_DIR, config.PUBLIC_BASE_URL);
}
