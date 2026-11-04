/** Fichier à stocker. Le type MIME est déterminé côté serveur par la signature binaire, jamais par le client. */
export interface StoredFileInput {
  /** Dossier logique : « avatars », « equipment »... */
  folder: string;
  buffer: Buffer;
  contentType: string;
  /** Extension sans point (jpg, png, webp). */
  extension: string;
}

export interface FileStorage {
  /** Enregistre le fichier et renvoie sa clé stable (ex. « avatars/3f2a....png »). */
  save(file: StoredFileInput): Promise<string>;
  /** URL publique stable correspondant à une clé. */
  url(key: string): string;
  /** Supprime le fichier ; sans erreur s'il n'existe pas. */
  delete(key: string): Promise<void>;
}
