import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { loadConfig } from "../../src/config";
import { LocalFileStorage } from "../../src/shared/storage/local-storage";
import { bearer, buildTestApp, createCategory, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb, testClient } from "./helpers";

describe("fiche publique sur une vraie base", () => {
  let t: TestApp;

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
  });

  const richEquipment = async () => {
    const category = await createCategory(t, "Laptop");
    const supplier = await t.db.supplier.create({ data: { name: "Fournisseur Secret SA" } });
    return t.db.equipment.create({
      data: {
        name: "Portable Dell",
        serialNumber: "SN-PUB-1",
        categoryId: category.id,
        supplierId: supplier.id,
        purchasePrice: 650000,
        purchaseDate: new Date("2026-01-10"),
        notes: "NOTE INTERNE CONFIDENTIELLE",
        location: "Salle A",
      },
    });
  };

  it("répond 200 sans aucun jeton avec la fiche d'identification", async () => {
    const e = await richEquipment();
    const res = await t.api.get(`/public/equipments/${e.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Portable Dell", category: "Laptop", serialNumber: "SN-PUB-1", location: "Salle A", assignee: null });
  });

  it("ne contient ni prix, ni notes, ni fournisseur, ni date d'achat", async () => {
    const e = await richEquipment();
    const text = (await t.api.get(`/public/equipments/${e.id}`)).text;
    for (const secret of ["650000", "NOTE INTERNE", "Fournisseur Secret", "purchase", "supplier", "notes"]) expect(text).not.toContain(secret);
  });

  it("équipement affecté : type et nom du bénéficiaire, sans identifiant d'affectation", async () => {
    const e = await richEquipment();
    const manager = await createUserWithToken(t, "RESPONSABLE");
    const holder = await createUserWithToken(t, "EMPLOYE", "detenteur");
    const assigned = await t.api
      .post("/assignments")
      .set(bearer(manager.token))
      .send({ equipmentId: e.id, assigneeType: "USER", assigneeId: holder.user.id });
    const res = await t.api.get(`/public/equipments/${e.id}`);
    expect(res.body.data.status).toBe("ASSIGNED");
    expect(res.body.data.assignee).toEqual({ type: "USER", name: "detenteur Test" });
    expect(res.text).not.toContain(assigned.body.data.id);
    expect(res.text).not.toContain(holder.user.id);
  });

  it("UUID inconnu et identifiant mal formé : même 404, même corps", async () => {
    const unknown = await t.api.get("/public/equipments/3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10");
    const malformed = await t.api.get("/public/equipments/pas-un-uuid");
    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(malformed.body).toEqual(unknown.body);
  });

  it("limite de débit dédiée : 429 au-delà du seuil, sans toucher aux routes authentifiées", async () => {
    const config = loadConfig({
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "x",
      JWT_SECRET: "integration-secret-integration-secret",
      NODE_ENV: "test",
      RATE_LIMIT_GLOBAL: "100000",
      RATE_LIMIT_AUTH: "100000",
      RATE_LIMIT_PUBLIC: "3",
    });
    const db = testClient();
    const { app } = createApp({
      config,
      db,
      storage: new LocalFileStorage("./uploads-test", "http://localhost"),
      logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
      checkDb: async () => undefined,
    });
    const api = request(app);
    const id = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await api.get(`/public/equipments/${id}`)).status);
    expect(statuses).toEqual([404, 404, 404, 429, 429]);
    const limited = await api.get(`/public/equipments/${id}`);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    // Les autres routes ne partagent pas ce compteur.
    expect((await api.get("/health")).status).toBe(200);
    expect((await api.get("/users/me")).status).toBe(401);
    await db.$disconnect();
  });
});
