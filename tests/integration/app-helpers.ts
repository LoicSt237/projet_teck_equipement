import bcrypt from "bcrypt";
import type { PrismaClient, Role } from "@prisma/client";
import request from "supertest";
import { vi } from "vitest";
import { createApp } from "../../src/app";
import { loadConfig } from "../../src/config";
import { LocalFileStorage } from "../../src/shared/storage/local-storage";
import { testClient } from "./helpers";

export const PASSWORD = "Secret!2024";

/** Monte l'application COMPLÈTE sur la base de test (mêmes modules et mêmes gardes qu'en production). */
export function buildTestApp(db: PrismaClient = testClient(), env: Record<string, string> = {}) {
  const config = loadConfig({
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "x",
    JWT_SECRET: "integration-secret-integration-secret",
    NODE_ENV: "test",
    BCRYPT_ROUNDS: "4",
    RATE_LIMIT_GLOBAL: "100000",
    RATE_LIMIT_AUTH: "100000",
    RATE_LIMIT_PUBLIC: "100000",
    ...env,
  });
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const { app } = createApp({
    config,
    db,
    storage: new LocalFileStorage("./uploads-test", "http://localhost"),
    logger,
    checkDb: async () => {
      await db.$queryRaw`SELECT 1`;
    },
  });
  return { app, db, logger, api: request(app) };
}

export type TestApp = ReturnType<typeof buildTestApp>;

/** Crée un compte directement en base puis se connecte par l'API pour obtenir un vrai jeton. */
export async function createUserWithToken(t: TestApp, role: Role, label = role.toLowerCase()) {
  const email = `${label}.${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.test`;
  const user = await t.db.user.create({
    data: { email, passwordHash: await bcrypt.hash(PASSWORD, 4), role, firstName: label, lastName: "Test" },
  });
  const res = await t.api.post("/auth/login").send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Connexion impossible pour ${email} : ${res.status}`);
  return { user, token: res.body.data.accessToken as string, refreshToken: res.body.data.refreshToken as string };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function createCategory(t: TestApp, name = `Cat-${Math.floor(Math.random() * 1e6)}`) {
  return t.db.category.create({ data: { name, nameKey: name.toLowerCase() } });
}

export async function createEquipment(t: TestApp, categoryId: string, extra: { status?: "AVAILABLE" | "ASSIGNED" | "RETIRED" | "IN_MAINTENANCE" } = {}) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}`;
  return t.db.equipment.create({ data: { name: `Matériel ${suffix}`, serialNumber: `SN-${suffix}`, categoryId, ...extra } });
}
