import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalFileStorage } from "./local-storage";
import { createS3Storage, S3FileStorage, type S3Like } from "./s3-storage";

const png = Buffer.from("89504e470d0a1a0a", "hex");

describe("LocalFileStorage", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
  });
  const make = async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "teck-store-"));
    dirs.push(dir);
    return { dir, storage: new LocalFileStorage(dir, "http://localhost:3000/") };
  };

  it("enregistre, expose une URL stable et supprime", async () => {
    const { dir, storage } = await make();
    const key = await storage.save({ folder: "avatars", buffer: png, contentType: "image/png", extension: "png" });
    expect(key).toMatch(/^avatars\/[0-9a-f-]{36}\.png$/);
    expect(storage.url(key)).toBe(`http://localhost:3000/uploads/${key}`);
    expect((await fs.readFile(path.join(dir, key))).equals(png)).toBe(true);
    await storage.delete(key);
    await expect(fs.stat(path.join(dir, key))).rejects.toThrow();
    await expect(storage.delete(key)).resolves.toBeUndefined();
  });

  it("refuse une clé qui sort du dossier racine", async () => {
    const { storage } = await make();
    await expect(storage.delete("../../etc/passwd")).rejects.toThrow(/invalide/);
  });
});

describe("S3FileStorage (double du client S3)", () => {
  function fake() {
    const sent: (PutObjectCommand | DeleteObjectCommand)[] = [];
    const client: S3Like = {
      send: async (command) => {
        sent.push(command);
        return {};
      },
    };
    return { sent, storage: new S3FileStorage({ bucket: "images", publicBaseUrl: "https://cdn.example.com/", client }) };
  }

  it("envoie un PutObject avec la clé, le type et le contenu", async () => {
    const { sent, storage } = fake();
    const key = await storage.save({ folder: "equipment", buffer: png, contentType: "image/png", extension: "png" });
    const cmd = sent[0] as PutObjectCommand;
    expect(cmd).toBeInstanceOf(PutObjectCommand);
    expect(cmd.input).toMatchObject({ Bucket: "images", Key: key, ContentType: "image/png" });
    expect(key).toMatch(/^equipment\/[0-9a-f-]{36}\.png$/);
  });

  it("l'URL est stable et indépendante du serveur (survit à un redéploiement)", async () => {
    const { storage } = fake();
    expect(storage.url("avatars/x.png")).toBe("https://cdn.example.com/avatars/x.png");
  });

  it("envoie un DeleteObject", async () => {
    const { sent, storage } = fake();
    await storage.delete("avatars/x.png");
    const cmd = sent[0] as DeleteObjectCommand;
    expect(cmd).toBeInstanceOf(DeleteObjectCommand);
    expect(cmd.input).toMatchObject({ Bucket: "images", Key: "avatars/x.png" });
  });

  it("propage l'échec du fournisseur", async () => {
    const client: S3Like = {
      send: async () => {
        throw new Error("S3 indisponible");
      },
    };
    const storage = new S3FileStorage({ bucket: "b", publicBaseUrl: "https://x", client });
    await expect(
      storage.save({ folder: "avatars", buffer: png, contentType: "image/png", extension: "png" }),
    ).rejects.toThrow("S3 indisponible");
  });

  it("createS3Storage nomme les variables manquantes", () => {
    expect(() => createS3Storage({ S3_REGION: "auto" })).toThrow(/S3_BUCKET.*S3_ACCESS_KEY_ID/);
  });
});
