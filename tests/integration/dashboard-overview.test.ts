import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("tableau de bord : vue d'ensemble", () => {
  let t: TestApp;
  let token: string;
  let userId: string;
  let categoryId: string;
  let n = 0;

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    const manager = await createUserWithToken(t, "RESPONSABLE");
    token = manager.token;
    userId = manager.user.id;
    categoryId = (await createCategory(t)).id;
  });

  type Status = "AVAILABLE" | "ASSIGNED" | "IN_MAINTENANCE" | "RETIRED" | "A_COMPLETER";
  const equipment = (status: Status, extra: { condition?: "FONCTIONNEL" | "NON_FONCTIONNEL"; purchasePrice?: number | null } = {}) =>
    t.db.equipment.create({ data: { name: `Matériel ${++n}`, serialNumber: `SN-OV-${n}`, categoryId, status, ...extra } });
  const overview = async (auth = token) => (await t.api.get("/dashboard/kpis").set(bearer(auth))).body.data as {
    equipments: { total: number };
    overview: {
      situation: Record<string, number>;
      parkValue: { total: number; pricedCount: number; unpricedCount: number; currency: string };
      topDepartments: Array<{ departmentId: string; name: string; count: number }>;
    };
  };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

  describe("répartition par situation", () => {
    it("groupes disjoints dont la somme égale le total ; maintenance non fonctionnelle comptée une seule fois", async () => {
      await equipment("ASSIGNED");
      await equipment("ASSIGNED");
      await equipment("AVAILABLE");
      await equipment("IN_MAINTENANCE");
      await equipment("IN_MAINTENANCE", { condition: "NON_FONCTIONNEL" });
      await equipment("AVAILABLE", { condition: "NON_FONCTIONNEL" });
      await equipment("ASSIGNED", { condition: "NON_FONCTIONNEL" });
      await equipment("RETIRED", { condition: "NON_FONCTIONNEL" });
      await equipment("A_COMPLETER");
      const data = await overview();
      expect(data.overview.situation).toEqual({ inService: 2, inStock: 1, inMaintenance: 2, broken: 2, retired: 1, toComplete: 1 });
      expect(sum(data.overview.situation)).toBe(data.equipments.total);
      expect(data.equipments.total).toBe(9);
    });

    it("parc vide : tout à zéro, sans erreur", async () => {
      const data = await overview();
      expect(data.overview.situation).toEqual({ inService: 0, inStock: 0, inMaintenance: 0, broken: 0, retired: 0, toComplete: 0 });
      expect(data.overview.parkValue).toEqual({ total: 0, pricedCount: 0, unpricedCount: 0, currency: "FCFA" });
      expect(data.overview.topDepartments).toEqual([]);
    });
  });

  describe("valeur du parc", () => {
    it("somme des prix d'achat des équipements non retirés ; les équipements sans prix sont comptés à part", async () => {
      await equipment("AVAILABLE", { purchasePrice: 850_000 });
      await equipment("ASSIGNED", { purchasePrice: 1_250_000.5 });
      await equipment("AVAILABLE", { purchasePrice: null });
      await equipment("IN_MAINTENANCE", { purchasePrice: 400_000 });
      await equipment("RETIRED", { purchasePrice: 9_000_000 });
      const { parkValue } = (await overview()).overview;
      expect(parkValue).toEqual({ total: 2_500_000.5, pricedCount: 3, unpricedCount: 1, currency: "FCFA" });
    });

    it("grande valeur : pas de perte de précision sur un montant de plusieurs centaines de millions", async () => {
      await equipment("AVAILABLE", { purchasePrice: 385_000_000 });
      expect((await overview()).overview.parkValue.total).toBe(385_000_000);
    });
  });

  describe("services qui détiennent le plus d'équipements", () => {
    async function department(name: string, users = 1) {
      const dept = await t.db.department.create({ data: { name } });
      const position = await t.db.position.create({ data: { name: `Poste ${name}`, departmentId: dept.id } });
      const members = await Promise.all(
        Array.from({ length: users }, (_, i) => t.db.user.create({ data: { email: `${name}${i}@example.test`.toLowerCase().replace(/\s/g, ""), passwordHash: "x", role: "EMPLOYE", firstName: name, lastName: `U${i}`, departmentId: dept.id } })),
      );
      return { dept, position, members };
    }
    const assign = async (equipmentId: string, assigneeType: "USER" | "POSITION" | "DEPARTMENT", assigneeId: string, status: "ACTIVE" | "RETURNED" = "ACTIVE") => {
      await t.db.assignment.create({ data: { equipmentId, assigneeType, assigneeId, status, ...(status === "RETURNED" ? { endedAt: new Date() } : {}) } });
    };

    it("compte les équipements affectés au service, à ses postes et à ses utilisateurs, une seule fois chacun, classés", async () => {
      const it1 = await department("Informatique", 2);
      const fin = await department("Finance");
      const rh = await department("RH");
      for (let i = 0; i < 3; i++) await assign((await equipment("ASSIGNED")).id, "USER", it1.members[i % 2]!.id);
      await assign((await equipment("ASSIGNED")).id, "POSITION", it1.position.id);
      await assign((await equipment("ASSIGNED")).id, "DEPARTMENT", it1.dept.id);
      await assign((await equipment("ASSIGNED")).id, "DEPARTMENT", fin.dept.id);
      await assign((await equipment("ASSIGNED")).id, "USER", fin.members[0]!.id);
      await assign((await equipment("ASSIGNED")).id, "POSITION", rh.position.id);
      // Retourné : ne compte plus.
      await assign((await equipment("AVAILABLE")).id, "USER", rh.members[0]!.id, "RETURNED");
      const { topDepartments } = (await overview()).overview;
      expect(topDepartments.map((d) => [d.name, d.count])).toEqual([["Informatique", 5], ["Finance", 2], ["RH", 1]]);
    });

    it("à égalité, ordre alphabétique ; au plus cinq services ; moins de cinq : pas de ligne vide", async () => {
      const names = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"];
      for (const name of names) {
        const d = await department(name);
        await assign((await equipment("ASSIGNED")).id, "DEPARTMENT", d.dept.id);
      }
      const { topDepartments } = (await overview()).overview;
      expect(topDepartments.map((d) => d.name)).toEqual(["Alpha", "Bravo", "Charlie", "Delta", "Echo"]);
    });

    it("un utilisateur sans service n'apporte aucun équipement à un service ; aucun équipement rattaché : liste vide", async () => {
      await assign((await equipment("ASSIGNED")).id, "USER", userId);
      expect((await overview()).overview.topDepartments).toEqual([]);
    });
  });

  it("accessible à tout rôle qui lit le tableau de bord, sans jeton 401", async () => {
    await equipment("AVAILABLE", { purchasePrice: 100 });
    const employee = await createUserWithToken(t, "EMPLOYE");
    expect((await overview(employee.token)).overview.parkValue.total).toBe(100);
    expect((await t.api.get("/dashboard/kpis")).status).toBe(401);
  });

  it("anciens champs conservés (réponse additive)", async () => {
    await equipment("AVAILABLE");
    const body = (await t.api.get("/dashboard/kpis").set(bearer(token))).body.data;
    expect(Object.keys(body)).toEqual(expect.arrayContaining(["equipments", "assignments", "inventories", "labels", "updatedAt", "overview"]));
    expect(body.equipments).toHaveProperty("byStatus");
    expect(body.equipments).toHaveProperty("byCategory");
  });
});
