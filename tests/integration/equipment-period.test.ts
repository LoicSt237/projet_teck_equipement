import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("GET /equipments : période d'ajout", () => {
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
    // Dates d'ajout connues, dont deux aux limites exactes de la journée du 15 mars.
    const rows: Array<[string, string, string]> = [
      ["A", "SN-A", "2026-01-10T12:00:00.000Z"],
      ["B", "SN-B", "2026-03-15T00:00:00.000Z"],
      ["C", "SN-C", "2026-03-15T23:59:59.999Z"],
      ["D", "SN-D", "2026-03-16T00:00:00.000Z"],
      ["E", "SN-E", "2026-06-01T08:00:00.000Z"],
    ];
    for (const [name, serialNumber, createdAt] of rows) {
      await t.db.equipment.create({ data: { name: `Poste ${name}`, serialNumber, categoryId, createdAt, status: name === "B" ? "RETIRED" : "AVAILABLE" } });
    }
  });

  const list = (query: string) => t.api.get(`/equipments?${query}`).set(bearer(token));
  const serials = (res: { body: { data: Array<{ serialNumber: string }> } }) => res.body.data.map((e) => e.serialNumber).sort();

  it("période valide : seuls les équipements ajoutés dans la période, total cohérent", async () => {
    const res = await list("createdFrom=2026-03-01&createdTo=2026-03-31");
    expect(res.status).toBe(200);
    expect(serials(res)).toEqual(["SN-B", "SN-C", "SN-D"]);
    expect(res.body.meta.total).toBe(3);
  });

  it("bornes incluses : un seul jour couvre de 00:00:00.000 à 23:59:59.999", async () => {
    const res = await list("createdFrom=2026-03-15&createdTo=2026-03-15");
    expect(serials(res)).toEqual(["SN-B", "SN-C"]);
    expect(res.body.meta.total).toBe(2);
  });

  it("borne de début seule", async () => {
    const res = await list("createdFrom=2026-03-16");
    expect(serials(res)).toEqual(["SN-D", "SN-E"]);
  });

  it("borne de fin seule", async () => {
    const res = await list("createdTo=2026-01-31");
    expect(serials(res)).toEqual(["SN-A"]);
  });

  it("sans période : tous les équipements (comportement inchangé)", async () => {
    const res = await list("");
    expect(res.body.meta.total).toBe(5);
  });

  it("période sans équipement : liste vide, total 0", async () => {
    const res = await list("createdFrom=1999-01-01&createdTo=1999-12-31");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it("combinée à la recherche et au statut : tous les critères s'appliquent", async () => {
    const res = await list("createdFrom=2026-03-01&createdTo=2026-03-31&status=AVAILABLE");
    expect(serials(res)).toEqual(["SN-C", "SN-D"]);
    const searched = await list("createdFrom=2026-03-01&createdTo=2026-06-30&search=Poste%20E");
    expect(serials(searched)).toEqual(["SN-E"]);
  });

  it("la pagination suit le filtre : total complet, page limitée", async () => {
    const res = await list("createdFrom=2026-03-01&createdTo=2026-06-30&limit=2&page=1");
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ total: 4, totalPages: 2 });
  });

  it("le tri par date d'ajout respecte la période", async () => {
    const res = await list("createdFrom=2026-03-01&createdTo=2026-06-30&sortBy=createdAt&sortOrder=asc");
    expect(res.body.data.map((e: { serialNumber: string }) => e.serialNumber)).toEqual(["SN-B", "SN-C", "SN-D", "SN-E"]);
  });

  it("fin avant début : 400 VALIDATION_ERROR sur createdTo", async () => {
    const res = await list("createdFrom=2026-03-20&createdTo=2026-03-10");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: "query.createdTo" })]));
  });

  it.each(["2026-13-40", "15/03/2026", "hier", "2026-3-5"])("date invalide « %s » : 400", async (bad) => {
    const res = await list(`createdFrom=${encodeURIComponent(bad)}`);
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: "query.createdFrom" })]));
  });

  it("sans jeton : 401", async () => {
    expect((await t.api.get("/equipments?createdFrom=2026-03-01")).status).toBe(401);
  });
});
