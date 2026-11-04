import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createEquipment, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("tableau de bord : agrégation SQL toujours cohérente", () => {
  let t: TestApp;
  let manager: { token: string; user: { id: string } };
  let employee: { token: string; user: { id: string } };

  beforeAll(() => {
    t = buildTestApp();
  });
  afterAll(async () => {
    await t.db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    manager = await createUserWithToken(t, "RESPONSABLE");
    employee = await createUserWithToken(t, "EMPLOYE");
  });

  const kpis = async () => (await t.api.get("/dashboard/kpis").set(bearer(employee.token))).body.data;

  it("base vide : totaux à zéro et répartitions vides, sans erreur", async () => {
    const res = await t.api.get("/dashboard/kpis").set(bearer(employee.token));
    expect(res.status).toBe(200);
    expect(res.body.data.equipments).toEqual({ total: 0, byStatus: {}, byCategory: [] });
    expect(res.body.data.assignments).toEqual({ active: 0, byAssigneeType: { USER: 0, DEPARTMENT: 0, POSITION: 0 } });
    expect(res.body.data.inventories.inProgress).toBe(0);
  });

  it("répartition par statut et par catégorie, avec les disponibles de chaque catégorie", async () => {
    const laptop = await createCategory(t, "Laptop");
    const screen = await createCategory(t, "Écran");
    await createEquipment(t, laptop.id);
    await createEquipment(t, laptop.id);
    await createEquipment(t, laptop.id, { status: "IN_MAINTENANCE" });
    await createEquipment(t, screen.id);
    const data = await kpis();
    expect(data.equipments.total).toBe(4);
    expect(data.equipments.byStatus).toEqual({ AVAILABLE: 3, IN_MAINTENANCE: 1 });
    expect(data.equipments.byCategory).toEqual([
      { categoryId: laptop.id, name: "Laptop", total: 3, available: 2 },
      { categoryId: screen.id, name: "Écran", total: 1, available: 1 },
    ]);
  });

  it("après une affectation : actives +1 et disponibles de la catégorie −1, sans reconstruction", async () => {
    const category = await createCategory(t, "Laptop");
    const equipment = await createEquipment(t, category.id);
    await createEquipment(t, category.id);
    const before = await kpis();

    const res = await t.api
      .post("/assignments")
      .set(bearer(manager.token))
      .send({ equipmentId: equipment.id, assigneeType: "USER", assigneeId: employee.user.id });
    expect(res.status).toBe(201);

    const after = await kpis();
    expect(after.assignments.active).toBe(before.assignments.active + 1);
    expect(after.assignments.byAssigneeType.USER).toBe(1);
    expect(after.equipments.byCategory[0].available).toBe(before.equipments.byCategory[0].available - 1);
    expect(after.equipments.byStatus).toEqual({ AVAILABLE: 1, ASSIGNED: 1 });
  });

  it("après un retour en bon état : actives −1, disponibles +1", async () => {
    const category = await createCategory(t, "Laptop");
    const equipment = await createEquipment(t, category.id);
    const assigned = await t.api
      .post("/assignments")
      .set(bearer(manager.token))
      .send({ equipmentId: equipment.id, assigneeType: "USER", assigneeId: employee.user.id });
    const during = await kpis();
    expect(during.assignments.active).toBe(1);

    await t.api.post(`/assignments/${assigned.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "GOOD" });

    const after = await kpis();
    expect(after.assignments.active).toBe(0);
    expect(after.equipments.byCategory[0].available).toBe(1);
    expect(after.equipments.byStatus).toEqual({ AVAILABLE: 1 });
  });

  it("une suppression ou un changement de statut sont visibles à la lecture suivante", async () => {
    const category = await createCategory(t, "Laptop");
    const a = await createEquipment(t, category.id);
    await createEquipment(t, category.id);
    expect((await kpis()).equipments.total).toBe(2);
    await t.db.equipment.update({ where: { id: a.id }, data: { status: "RETIRED" } });
    expect((await kpis()).equipments.byStatus).toEqual({ AVAILABLE: 1, RETIRED: 1 });
    await t.db.equipment.delete({ where: { id: a.id } });
    expect((await kpis()).equipments.total).toBe(1);
  });

  it("les campagnes d'inventaire en cours sont comptées", async () => {
    await t.db.inventory.create({ data: { title: "T4" } });
    await t.db.inventory.create({ data: { title: "T3", status: "COMPLETED" } });
    expect((await kpis()).inventories.inProgress).toBe(1);
  });

  it("aucune route de reconstruction ; accessible à tout utilisateur connecté, pas sans jeton", async () => {
    expect((await t.api.post("/dashboard/kpis/rebuild").set(bearer(manager.token))).status).toBe(404);
    expect((await t.api.get("/dashboard/kpis")).status).toBe(401);
  });

  it("les libellés lisibles accompagnent les indicateurs", async () => {
    const data = await kpis();
    expect(data.labels.status.AVAILABLE).toBe("Disponible");
    expect(data.labels.assigneeType.DEPARTMENT).toBe("Départements");
  });
});
