import { randomUUID } from "crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { FileStorage, StoredFileInput } from "./file-storage";

/** Stockage sur disque local (développement, tests). Les fichiers sont servis sous /uploads. */
export class LocalFileStorage implements FileStorage {
  constructor(
    private readonly rootDir: string,
    private readonly publicBaseUrl: string,
  ) {}

  private resolve(key: string) {
    const full = path.resolve(this.rootDir, key);
    // Empêche toute sortie du dossier racine (../).
    if (!full.startsWith(path.resolve(this.rootDir) + path.sep)) throw new Error("Clé de fichier invalide");
    return full;
  }

  async save({ folder, buffer, extension }: StoredFileInput) {
    const key = `${folder}/${randomUUID()}.${extension}`;
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
    return key;
  }

  url(key: string) {
    return `${this.publicBaseUrl.replace(/\/$/, "")}/uploads/${key}`;
  }

  async delete(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }
}
