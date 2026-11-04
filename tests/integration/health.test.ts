import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { loadConfig } from "../../src/config";
import { LocalFileStorage } from "../../src/shared/storage/local-storage";
import { testClient } from "./helpers";

const config = loadConfig({
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "x",
  JWT_SECRET: "x".repeat(32),
  NODE_ENV: "test",
});
const silent = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };

const appFor = (db: PrismaClient) =>
  createApp({
    config,
    db,
    storage: new LocalFileStorage("./uploads", "http://localhost"),
    logger: silent,
    checkDb: async () => {
      await db.$queryRaw`SELECT 1`;
    },
  }).app;

describe("GET /health", () => {
  const healthy = testClient();
  // Port fermé : la base est injoignable.
  const broken = new PrismaClient({ datasourceUrl: "postgresql://nobody:nopass@127.0.0.1:1/none?connect_timeout=2" });

  afterAll(async () => {
    await healthy.$disconnect();
    await broken.$disconnect();
  });

  it("200 avec le statut ok quand la base répond, sans authentification", async () => {
    const res = await request(appFor(healthy)).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: "ok" } });
  });

  it("503 quand la base est injoignable, sans exposer le détail technique", async () => {
    const res = await request(appFor(broken)).get("/health");
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(JSON.stringify(res.body)).not.toMatch(/127\.0\.0\.1|nopass|ECONNREFUSED/);
    expect(silent.error).toHaveBeenCalled();
  });

  it("une route inconnue renvoie 404 ROUTE_NOT_FOUND", async () => {
    const res = await request(appFor(healthy)).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });
});
