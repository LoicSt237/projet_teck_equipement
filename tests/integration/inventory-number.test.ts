import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("numéro d'inventaire", () => {
  let t: TestApp;
  let token: string;
  let categoryId: string;

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    token = (await createUserWithToken(t, "RESPONSABLE")).token;
    categoryId = (await createCategory(t)).id;
  });

  const create = (serialNumber: string, extra: Record<string, unknown> = {}) =>
    t.api.post("/equipments").set(bearer(token)).send({ name: `Poste ${serialNumber}`, serialNumber, categoryId, ...extra });

  it("attribue INV-0001, INV-0002… dans l'ordre de création et l'expose partout", async () => {
    const a = await create("SN-A");
    const b = await create("SN-B");
    expect(a.status).toBe(201);
    expect(a.body.data.inventoryNumber).toBe("INV-0001");
    expect(b.body.data.inventoryNumber).toBe("INV-0002");
    expect(a.body.data).not.toHaveProperty("inventorySeq");
    const detail = await t.api.get(`/equipments/${b.body.data.id}`).set(bearer(token));
    expect(detail.body.data.inventoryNumber).toBe("INV-0002");
    const list = await t.api.get("/equipments?sortBy=createdAt&sortOrder=asc").set(bearer(token));
    expect(list.body.data.map((e: { inventoryNumber: string }) => e.inventoryNumber)).toEqual(["INV-0001", "INV-0002"]);
  });

  it("vingt créations simultanées : vingt numéros distincts, sans trou", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => create(`SN-PAR-${i}`)));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const numbers = results.map((r) => Number(String(r.body.data.inventoryNumber).slice(4))).sort((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("n'est jamais réutilisé après la suppression d'un équipement", async () => {
    const a = await create("SN-A");
    await create("SN-B");
    expect((await t.api.delete(`/equipments/${a.body.data.id}`).set(bearer(token))).status).toBe(200);
    const c = await create("SN-C");
    expect(c.body.data.inventoryNumber).toBe("INV-0003");
  });

  it("ignore un numéro envoyé par le client, à la création comme à la modification", async () => {
    const a = await create("SN-A", { inventoryNumber: "INV-9999", inventorySeq: 9999 });
    expect(a.body.data.inventoryNumber).toBe("INV-0001");
    const patched = await t.api.patch(`/equipments/${a.body.data.id}`).set(bearer(token)).send({ name: "Renommé", inventoryNumber: "INV-7777", inventorySeq: 7777 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.inventoryNumber).toBe("INV-0001");
  });

  it("les équipements importés par fichier reçoivent leur numéro", async () => {
    const csv = "Nom,Numéro de série,Catégorie\nA,IMP-1,Écrans\nB,IMP-2,Écrans\n";
    const res = await t.api.post("/equipments/import").set(bearer(token)).attach("file", Buffer.from(csv), "parc.csv");
    expect(res.status).toBe(201);
    const rows = await t.db.equipment.findMany({ orderBy: { inventorySeq: "asc" }, select: { inventorySeq: true } });
    expect(rows.map((r) => r.inventorySeq)).toEqual([1, 2]);
  });

  describe("GET /equipments/by-inventory-number/:number", () => {
    it.each(["INV-0001", "inv-0001", "INV1", "0001", "1"])("trouve l'équipement avec « %s »", async (raw) => {
      const a = await create("SN-A");
      const res = await t.api.get(`/equipments/by-inventory-number/${encodeURIComponent(raw)}`).set(bearer(token));
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(a.body.data.id);
    });

    it.each(["INV-0099", "abc", "0", "INV-", "1%20OR%201=1"])("répond le même 404 pour « %s »", async (raw) => {
      await create("SN-A");
      const res = await t.api.get(`/equipments/by-inventory-number/${raw}`).set(bearer(token));
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("EQUIPMENT_NOT_FOUND");
    });

    it("exige une connexion ; tous les rôles authentifiés peuvent lire", async () => {
      await create("SN-A");
      expect((await t.api.get("/equipments/by-inventory-number/1")).status).toBe(401);
      const employee = await createUserWithToken(t, "EMPLOYE");
      expect((await t.api.get("/equipments/by-inventory-number/1").set(bearer(employee.token))).status).toBe(200);
    });
  });

  it("la recherche textuelle trouve un équipement par son numéro (« 0002 », « inv-2 », « 2 »)", async () => {
    await create("SN-A");
    const b = await create("SN-B");
    for (const q of ["0002", "inv-2", "2"]) {
      const res = await t.api.get(`/equipments?search=${encodeURIComponent(q)}`).set(bearer(token));
      expect(res.body.data.map((e: { id: string }) => e.id)).toContain(b.body.data.id);
    }
    const none = await t.api.get("/equipments?search=INV-0500").set(bearer(token));
    expect(none.body.data).toEqual([]);
  });

  it("figure sur la fiche publique et dans l'export CSV", async () => {
    const a = await create("SN-A");
    const sheet = await t.api.get(`/public/equipments/${a.body.data.id}`);
    expect(sheet.body.data.inventoryNumber).toBe("INV-0001");
    const csv = await t.api.get("/equipments/export?format=csv").set(bearer(token));
    expect(csv.text).toContain("N° d'inventaire");
    expect(csv.text).toContain("INV-0001");
  });
});
