import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import type { Db } from "./db/client";
import { listRoutes, unguardedRoutes } from "./shared/auth/route-inspector";
import type { FileStorage } from "./shared/storage/file-storage";

// Aucune requête n'est émise : on ne fait qu'assembler l'application pour inspecter ses routes.
const config = loadConfig({
  DATABASE_URL: "postgresql://u:p@localhost:5432/x",
  JWT_SECRET: "x".repeat(32),
  NODE_ENV: "test",
});
const storage: FileStorage = { save: vi.fn(), url: (k) => k, delete: vi.fn() };
const { app } = createApp({ config, db: {} as Db, storage, checkDb: async () => undefined });

const label = (r: { method: string; path: string }) => `${r.method} ${r.path}`;

describe("couverture des gardes sur l'application réelle (D4)", () => {
  it("enregistre des routes (le test n'est pas vide)", () => {
    expect(listRoutes(app).length).toBeGreaterThan(20);
  });

  it("aucune route non publique n'est dépourvue de garde d'autorisation", () => {
    expect(unguardedRoutes(app).map(label)).toEqual([]);
  });

  it("seules les routes déclarées publiques sont accessibles sans jeton", () => {
    const publicRoutes = listRoutes(app)
      .filter((r) => r.public)
      .map(label)
      .sort();
    expect(publicRoutes).toEqual(
      [
        "GET /health",
        "GET /public/equipments/:id",
        "POST /auth/register",
        "POST /auth/login",
        "POST /auth/refresh",
        "POST /auth/logout",
      ].sort(),
    );
  });

  it("seules les cinq routes de vidage existent, toutes gardées par list:purge ; aucune écriture directe dans le journal d'audit", () => {
    const routes = listRoutes(app);
    expect(routes.filter((r) => /purge/i.test(r.path)).map(label).sort()).toEqual(
      ["POST /equipments/purge", "POST /categories/purge", "POST /users/purge", "POST /departments/purge", "POST /positions/purge"].sort(),
    );
    expect(routes.filter((r) => /purge/i.test(r.path)).every((r) => r.guard === "list:purge")).toBe(true);
    expect(routes.map(label).filter((l) => /audit/i.test(l) && !l.startsWith("GET"))).toEqual([]);
  });

  it("chaque action de la matrice utilisée par une route existe (garde nommée)", () => {
    const guards = listRoutes(app)
      .map((r) => r.guard)
      .filter(Boolean);
    expect(guards).toContain("users:write");
    expect(guards).toContain("organization:write");
    expect(guards).toContain("owner-or-admin");
  });
});
