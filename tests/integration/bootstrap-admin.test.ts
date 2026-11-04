import bcrypt from "bcrypt";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bootstrapAdmin } from "../../src/scripts/bootstrap-admin";
import { resetDb, testClient } from "./helpers";

const env = {
  ADMIN_EMAIL: "Admin@Example.com",
  ADMIN_PASSWORD: "Secret!2024",
  ADMIN_FIRST_NAME: "Awa",
  ADMIN_LAST_NAME: "Diallo",
  BCRYPT_ROUNDS: "4",
};

describe("amorçage du premier administrateur", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = testClient();
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(db);
  });

  it("crée un administrateur actif, e-mail en minuscules, mot de passe haché", async () => {
    const result = await bootstrapAdmin(db, env);
    expect(result).toEqual({ created: true, email: "admin@example.com" });
    const user = await db.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    expect(user.role).toBe("ADMIN");
    expect(user.isActive).toBe(true);
    expect(user.passwordHash).not.toContain("Secret!2024");
    expect(await bcrypt.compare("Secret!2024", user.passwordHash)).toBe(true);
  });

  it("double exécution : un seul administrateur, rien n'est modifié", async () => {
    await bootstrapAdmin(db, env);
    const before = await db.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    const second = await bootstrapAdmin(db, { ...env, ADMIN_PASSWORD: "AutreMotDePasse!1" });
    expect(second.created).toBe(false);
    expect(await db.user.count({ where: { email: "admin@example.com" } })).toBe(1);
    const after = await db.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it("deux amorçages simultanés : un seul administrateur, aucune erreur", async () => {
    const results = await Promise.all([bootstrapAdmin(db, env), bootstrapAdmin(db, env)]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.user.count()).toBe(1);
  });

  it("refuse de s'exécuter sans ADMIN_EMAIL ou ADMIN_PASSWORD (aucun identifiant par défaut)", async () => {
    await expect(bootstrapAdmin(db, { ...env, ADMIN_PASSWORD: undefined })).rejects.toThrow(/ADMIN_PASSWORD/);
    await expect(bootstrapAdmin(db, { ...env, ADMIN_EMAIL: undefined })).rejects.toThrow(/ADMIN_EMAIL/);
    expect(await db.user.count()).toBe(0);
  });
});
