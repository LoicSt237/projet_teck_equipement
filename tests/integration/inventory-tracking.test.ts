import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createEquipment, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("campagnes d'inventaire par service et résultats détaillés", () => {
  let t: TestApp;
  let manager: { token: string; user: { id: string } };
  let categoryId: string;

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    manager = await createUserWithToken(t, "RESPONSABLE");
    categoryId = (await createCategory(t)).id;
  });

  /** Affecte directement en base (l'API d'affectation est testée ailleurs). */
  async function assign(equipmentId: string, assigneeType: "USER" | "POSITION" | "DEPARTMENT", assigneeId: string, status: "ACTIVE" | "RETURNED" = "ACTIVE") {
    await t.db.assignment.create({ data: { equipmentId, assigneeType, assigneeId, status, ...(status === "RETURNED" ? { endedAt: new Date() } : {}) } });
    if (status === "ACTIVE") await t.db.equipment.update({ where: { id: equipmentId }, data: { status: "ASSIGNED" } });
  }

  async function finance() {
    const department = await t.db.department.create({ data: { name: "Finance" } });
    const position = await t.db.position.create({ data: { name: "Comptable", departmentId: department.id } });
    const member = await t.db.user.create({
      data: { email: "marie@example.test", passwordHash: "x", role: "EMPLOYE", firstName: "Marie", lastName: "Ngo", departmentId: department.id },
    });
    return { department, position, member };
  }

  const create = (body: Record<string, unknown>) => t.api.post("/inventories").set(bearer(manager.token)).send(body);
  const detail = (id: string) => t.api.get(`/inventories/${id}`).set(bearer(manager.token));

  describe("création par département", () => {
    it("ajoute les équipements affectés au département, à ses postes et à ses utilisateurs, sans doublon ni équipement d'un autre service", async () => {
      const { department, position, member } = await finance();
      const other = await t.db.department.create({ data: { name: "RH" } });
      const [direct, viaPosition, viaUser, elsewhere, returned, free] = await Promise.all(Array.from({ length: 6 }, () => createEquipment(t, categoryId)));
      await assign(direct!.id, "DEPARTMENT", department.id);
      await assign(viaPosition!.id, "POSITION", position.id);
      await assign(viaUser!.id, "USER", member.id);
      await assign(elsewhere!.id, "DEPARTMENT", other.id);
      await assign(returned!.id, "USER", member.id, "RETURNED");
      void free;

      const res = await create({ title: "Finance T4", departmentId: department.id });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ departmentId: department.id, departmentName: "Finance", totals: { total: 3, found: 0, missing: 3 } });

      const got = await detail(res.body.data.id);
      expect(got.body.data.items.map((i: { equipmentId: string }) => i.equipmentId).sort()).toEqual([direct!.id, viaPosition!.id, viaUser!.id].sort());
      expect(got.body.data.departmentName).toBe("Finance");
    });

    it("département inconnu : 404 et aucune campagne créée", async () => {
      const res = await create({ title: "Fantôme", departmentId: "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10" });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("DEPARTMENT_NOT_FOUND");
      expect(await t.db.inventory.count()).toBe(0);
    });

    it("identifiant de département mal formé : 400", async () => {
      expect((await create({ title: "Campagne", departmentId: "pas-un-uuid" })).status).toBe(400);
    });

    it("service sans équipement affecté : campagne créée vide, avec un message", async () => {
      const { department } = await finance();
      const res = await create({ title: "Finance vide", departmentId: department.id });
      expect(res.status).toBe(201);
      expect(res.body.data.totals.total).toBe(0);
      expect(res.body.data.message).toMatch(/Aucun équipement/);
    });

    it("sans département : comportement inchangé (campagne vide, sans service)", async () => {
      const res = await create({ title: "Campagne libre" });
      expect(res.status).toBe(201);
      expect(res.body.data.departmentId).toBeNull();
    });

    it("la suppression du département détache la campagne sans la supprimer", async () => {
      const { department } = await finance();
      const id = (await create({ title: "Finance", departmentId: department.id })).body.data.id as string;
      await t.db.user.updateMany({ data: { departmentId: null } });
      await t.db.position.deleteMany();
      await t.db.department.delete({ where: { id: department.id } });
      const got = await detail(id);
      expect(got.status).toBe(200);
      expect(got.body.data.departmentId).toBeNull();
    });
  });

  describe("pointage et totaux", () => {
    async function campaign(count: number) {
      const equipments = await Promise.all(Array.from({ length: count }, () => createEquipment(t, categoryId)));
      await Promise.all(equipments.map((e) => t.db.equipment.update({ where: { id: e.id }, data: { location: "Bureau 1" } })));
      const id = (await create({ title: "Campagne" })).body.data.id as string;
      await t.api.post(`/inventories/${id}/items`).set(bearer(manager.token)).send({ equipmentIds: equipments.map((e) => e.id) });
      const items = (await detail(id)).body.data.items as Array<{ id: string; equipmentId: string }>;
      const itemOf = (equipmentId: string) => items.find((i) => i.equipmentId === equipmentId)!.id;
      const check = (equipmentId: string, body: Record<string, unknown>) =>
        t.api.patch(`/inventories/${id}/items/${itemOf(equipmentId)}`).set(bearer(manager.token)).send(body);
      return { id, equipments, check };
    }

    it("distingue vérifiée, autre localisation, introuvable et non vérifiée ; la liste donne les mêmes totaux", async () => {
      const { id, equipments, check } = await campaign(5);
      await check(equipments[0]!.id, { found: true });
      await check(equipments[1]!.id, { found: true, foundLocation: "bureau 1" }); // même lieu (casse) : vérifiée
      await check(equipments[2]!.id, { found: true, foundLocation: "Salle B" }); // ailleurs
      await check(equipments[3]!.id, { found: false, note: "introuvable" });
      // equipments[4] : jamais pointé

      const got = (await detail(id)).body.data;
      expect(got.totals).toEqual({ total: 5, found: 3, missing: 2, verified: 2, otherLocation: 1, notFound: 1, unverified: 1 });
      const results = Object.fromEntries(got.items.map((i: { equipmentId: string; result: string }) => [i.equipmentId, i.result]));
      expect(results).toMatchObject({
        [equipments[0]!.id]: "VERIFIED",
        [equipments[1]!.id]: "VERIFIED",
        [equipments[2]!.id]: "OTHER_LOCATION",
        [equipments[3]!.id]: "NOT_FOUND",
        [equipments[4]!.id]: "UNVERIFIED",
      });
      const moved = got.items.find((i: { equipmentId: string }) => i.equipmentId === equipments[2]!.id);
      expect(moved).toMatchObject({ foundLocation: "Salle B", expectedLocation: "Bureau 1" });

      const list = await t.api.get("/inventories").set(bearer(manager.token));
      expect(list.body.data[0].totals).toEqual(got.totals);
    });

    it("à la clôture, une ligne jamais pointée compte comme introuvable ; la clôture n'est pas bloquée", async () => {
      const { id, equipments, check } = await campaign(3);
      await check(equipments[0]!.id, { found: true });
      const closed = await t.api.post(`/inventories/${id}/close`).set(bearer(manager.token));
      expect(closed.status).toBe(200);
      expect(closed.body.data.totals).toEqual({ total: 3, found: 1, missing: 2, verified: 1, otherLocation: 0, notFound: 2, unverified: 0 });
      expect(closed.body.data.items.filter((i: { result: string }) => i.result === "NOT_FOUND")).toHaveLength(2);
      const list = await t.api.get("/inventories").set(bearer(manager.token));
      expect(list.body.data[0].totals.notFound).toBe(2);
    });

    it("une localisation constatée est ignorée pour une ligne non trouvée et effacée si on repointe au même endroit", async () => {
      const { id, equipments, check } = await campaign(1);
      await check(equipments[0]!.id, { found: false, foundLocation: "Ailleurs" });
      expect((await detail(id)).body.data.items[0].foundLocation).toBeNull();
      await check(equipments[0]!.id, { found: true, foundLocation: "Salle B" });
      expect((await detail(id)).body.data.items[0].result).toBe("OTHER_LOCATION");
      await check(equipments[0]!.id, { found: true, foundLocation: "Bureau 1" });
      const item = (await detail(id)).body.data.items[0];
      expect(item).toMatchObject({ result: "VERIFIED", foundLocation: null });
    });

    it("pointage refusé sur une campagne clôturée (INVENTORY_CLOSED)", async () => {
      const { id, equipments, check } = await campaign(1);
      await t.api.post(`/inventories/${id}/close`).set(bearer(manager.token));
      const res = await check(equipments[0]!.id, { found: true });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("INVENTORY_CLOSED");
    });
  });
});
