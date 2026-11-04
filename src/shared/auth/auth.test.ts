import express, { Router } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createErrorHandler } from "../errors";
import { type AuthUser, authenticate, authorize, ownerOrAdmin, publicRoute } from "./middleware";
import { type Action, PERMISSIONS, ROLES, type Role, isAllowed } from "./permissions";
import { unguardedRoutes } from "./route-inspector";

const silent = { error: () => {}, warn: () => {}, info: () => {} };

// Jeton factice « role:<ROLE>:<id> » pour tester sans JWT.
const verify = (token: string): AuthUser | null => {
  const [kind, role, id] = token.split(":");
  return kind === "tok" && ROLES.includes(role as Role) ? { id: id ?? "u1", role: role as Role } : null;
};
const as = (role: Role, id = "u1") => `Bearer tok:${role}:${id}`;

function makeApp(action: Action) {
  const app = express();
  app.use(express.json());
  app.post("/thing", authenticate(verify), authorize(action), (_req, res) => {
    res.json({ success: true });
  });
  app.patch("/users/:id/profile", authenticate(verify), ownerOrAdmin((req) => String(req.params.id)), (_req, res) => {
    res.json({ success: true });
  });
  app.use(createErrorHandler(silent));
  return app;
}

describe("matrice de permissions", () => {
  it.each(Object.keys(PERMISSIONS) as Action[])("%s ne référence que des rôles connus", (action) => {
    for (const role of PERMISSIONS[action] as readonly Role[]) expect(ROLES).toContain(role);
  });

  it("ADMIN est autorisé partout", () => {
    for (const action of Object.keys(PERMISSIONS) as Action[]) expect(isAllowed(action, "ADMIN")).toBe(true);
  });

  it("reflète la spec access-control", () => {
    expect(isAllowed("users:read", "RESPONSABLE")).toBe(true);
    expect(isAllowed("users:read", "AUDITEUR")).toBe(false);
    expect(isAllowed("users:write", "RESPONSABLE")).toBe(false);
    expect(isAllowed("organization:write", "RESPONSABLE")).toBe(false);
    expect(isAllowed("organization:read", "EMPLOYE")).toBe(true);
    expect(isAllowed("equipment:write", "EMPLOYE")).toBe(false);
    expect(isAllowed("equipment:write", "AUDITEUR")).toBe(false);
    expect(isAllowed("assignment:write", "AUDITEUR")).toBe(false);
    expect(isAllowed("category:write", "RESPONSABLE")).toBe(false);
    expect(isAllowed("inventory:write", "AUDITEUR")).toBe(true);
    expect(isAllowed("inventory:close", "AUDITEUR")).toBe(false);
    expect(isAllowed("inventory:read", "EMPLOYE")).toBe(false);
    expect(isAllowed("audit:read", "AUDITEUR")).toBe(true);
    expect(isAllowed("audit:read", "EMPLOYE")).toBe(false);
    expect(isAllowed("dashboard:read", "EMPLOYE")).toBe(true);
  });
});

describe("authenticate / authorize", () => {
  it("401 sans jeton", async () => {
    expect((await request(makeApp("equipment:write")).post("/thing")).status).toBe(401);
  });
  it("401 avec un jeton invalide", async () => {
    const res = await request(makeApp("equipment:write")).post("/thing").set("Authorization", "Bearer nope");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });
  it.each(ROLES)("equipment:write — %s", async (role) => {
    const res = await request(makeApp("equipment:write")).post("/thing").set("Authorization", as(role));
    expect(res.status).toBe(isAllowed("equipment:write", role) ? 200 : 403);
  });
  it("sans jeton puis employé sur la même route : 401 puis 403", async () => {
    const app = makeApp("equipment:write");
    expect((await request(app).post("/thing")).status).toBe(401);
    expect((await request(app).post("/thing").set("Authorization", as("EMPLOYE"))).status).toBe(403);
  });
  it.each(ROLES)("audit:read — %s", async (role) => {
    const res = await request(makeApp("audit:read")).post("/thing").set("Authorization", as(role));
    expect(res.status).toBe(role === "EMPLOYE" ? 403 : 200);
  });
});

describe("propriétaire ou administrateur", () => {
  const app = makeApp("users:read");
  it("le propriétaire passe", async () => {
    expect((await request(app).patch("/users/u1/profile").set("Authorization", as("EMPLOYE", "u1"))).status).toBe(200);
  });
  it("un autre non-administrateur reçoit 403", async () => {
    expect((await request(app).patch("/users/u2/profile").set("Authorization", as("RESPONSABLE", "u1"))).status).toBe(403);
  });
  it("un administrateur passe", async () => {
    expect((await request(app).patch("/users/u2/profile").set("Authorization", as("ADMIN", "a1"))).status).toBe(200);
  });
  it("sans jeton : 401", async () => {
    expect((await request(app).patch("/users/u1/profile")).status).toBe(401);
  });
});

describe("couverture des gardes (D4)", () => {
  it("détecte une route non publique sans autorisation", () => {
    const app = express();
    app.get("/ok", authenticate(verify), authorize("equipment:read"), (_req, res) => void res.end());
    app.get("/health", publicRoute(), (_req, res) => void res.end());
    app.delete("/oubli", authenticate(verify), (_req, res) => void res.end());
    const missing = unguardedRoutes(app);
    expect(missing.map((r) => `${r.method} ${r.path}`)).toEqual(["DELETE /oubli"]);
  });

  it("parcourt aussi les routeurs imbriqués", () => {
    const app = express();
    const router = Router();
    router.get("/", authenticate(verify), authorize("equipment:read"), (_req, res) => void res.end());
    router.post("/", authenticate(verify), (_req, res) => void res.end());
    app.use("/equipment", router);
    const missing = unguardedRoutes(app);
    expect(missing).toHaveLength(1);
    expect(missing[0]?.method).toBe("POST");
  });

  it("aucune route sans garde dans une appli entièrement protégée", () => {
    const app = express();
    app.get("/a", authenticate(verify), authorize("dashboard:read"), (_req, res) => void res.end());
    expect(unguardedRoutes(app)).toEqual([]);
  });
});
