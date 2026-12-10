import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createEquipment, createUserWithToken, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("équipements fantômes", () => {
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

  const ghosts = (token = manager.token, query = "") => t.api.get(`/inventories/ghosts${query}`).set(bearer(token));
  const monthsAgo = (n: number) => new Date(Date.now() - n * 31 * 86_400_000);

  /** Campagne clôturée en base, avec le résultat de chaque équipement (found) ; `endedAt` fixe l'ordre des campagnes. */
  async function closedCampaign(title: string, endedAt: Date, lines: Array<[string, boolean]>) {
    const inventory = await t.db.inventory.create({ data: { title, status: "COMPLETED", startedAt: endedAt, endedAt } });
    for (const [equipmentId, found] of lines) {
      await t.db.inventoryItem.create({ data: { inventoryId: inventory.id, equipmentId, found, checkedAt: found ? endedAt : null } });
    }
    return inventory;
  }

  it("introuvable lors des deux dernières campagnes clôturées → MISSING_TWICE", async () => {
    const lost = await createEquipment(t, categoryId);
    const fine = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(4), [[lost.id, false], [fine.id, true]]);
    await closedCampaign("T2", monthsAgo(1), [[lost.id, false], [fine.id, true]]);

    const res = await ghosts();
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ equipmentId: lost.id, reason: "MISSING_TWICE", missedInventories: 2, inventoryNumber: expect.stringMatching(/^INV-\d{4}$/) });
  });

  it("une seule absence ne suffit pas, ni une absence suivie d'une présence", async () => {
    const once = await createEquipment(t, categoryId);
    const back = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(4), [[once.id, true], [back.id, false]]);
    await closedCampaign("T2", monthsAgo(1), [[once.id, false], [back.id, true]]);
    expect((await ghosts()).body.data).toEqual([]);
  });

  it("seules les deux dernières campagnes comptent : une absence ancienne puis deux présences → pas fantôme", async () => {
    const e = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(6), [[e.id, false]]);
    await closedCampaign("T2", monthsAgo(3), [[e.id, true]]);
    await closedCampaign("T3", monthsAgo(1), [[e.id, true]]);
    expect((await ghosts()).body.data).toEqual([]);
  });

  it("une campagne en cours n'entre pas dans le calcul", async () => {
    const e = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(4), [[e.id, false]]);
    const open = await t.db.inventory.create({ data: { title: "En cours" } });
    await t.db.inventoryItem.create({ data: { inventoryId: open.id, equipmentId: e.id, found: false } });
    expect((await ghosts()).body.data).toEqual([]);
  });

  it("retrouvé lors d'un nouveau pointage : il disparaît de la liste", async () => {
    const e = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(4), [[e.id, false]]);
    await closedCampaign("T2", monthsAgo(2), [[e.id, false]]);
    expect((await ghosts()).body.data).toHaveLength(1);

    const created = await t.api.post("/inventories").set(bearer(manager.token)).send({ title: "Campagne T3" });
    const id = created.body.data.id as string;
    await t.api.post(`/inventories/${id}/items`).set(bearer(manager.token)).send({ equipmentIds: [e.id] });
    const item = (await t.api.get(`/inventories/${id}`).set(bearer(manager.token))).body.data.items[0];
    await t.api.patch(`/inventories/${id}/items/${item.id}`).set(bearer(manager.token)).send({ found: true });
    expect((await ghosts()).body.data).toEqual([]);
  });

  it("affecté et jamais vérifié depuis plus de 6 mois → NOT_VERIFIED ; affectation récente non signalée", async () => {
    const stale = await createEquipment(t, categoryId, { status: "ASSIGNED" });
    const recent = await createEquipment(t, categoryId, { status: "ASSIGNED" });
    const free = await createEquipment(t, categoryId);
    const holder = manager.user.id;
    for (const e of [stale, recent, free]) await t.db.equipment.update({ where: { id: e.id }, data: { createdAt: monthsAgo(12) } });
    await t.db.assignment.create({ data: { equipmentId: stale.id, assigneeType: "USER", assigneeId: holder, assignedAt: monthsAgo(9) } });
    await t.db.assignment.create({ data: { equipmentId: recent.id, assigneeType: "USER", assigneeId: holder, assignedAt: monthsAgo(1) } });

    const res = await ghosts();
    expect(res.body.data.map((g: { equipmentId: string }) => g.equipmentId)).toEqual([stale.id]);
    expect(res.body.data[0]).toMatchObject({ reason: "NOT_VERIFIED" });
    expect(res.body.data[0].monthsSinceVerified).toBeGreaterThanOrEqual(8);
  });

  it("une vérification récente remet le compteur à zéro ; le délai se règle par ?months=", async () => {
    const e = await createEquipment(t, categoryId, { status: "ASSIGNED" });
    await t.db.equipment.update({ where: { id: e.id }, data: { createdAt: monthsAgo(12) } });
    await t.db.assignment.create({ data: { equipmentId: e.id, assigneeType: "USER", assigneeId: manager.user.id, assignedAt: monthsAgo(9) } });
    expect((await ghosts()).body.data).toHaveLength(1);
    await closedCampaign("T1", monthsAgo(2), [[e.id, true]]);
    expect((await ghosts()).body.data).toEqual([]);
    expect((await ghosts(manager.token, "?months=1")).body.data).toHaveLength(1);
    expect((await ghosts(manager.token, "?months=0")).status).toBe(400);
  });

  it("un équipement retiré n'est jamais signalé ; les introuvables passent avant les non vérifiés", async () => {
    const retired = await createEquipment(t, categoryId, { status: "RETIRED" });
    const lost = await createEquipment(t, categoryId);
    const stale = await createEquipment(t, categoryId, { status: "ASSIGNED" });
    await t.db.equipment.update({ where: { id: stale.id }, data: { createdAt: monthsAgo(20) } });
    await t.db.assignment.create({ data: { equipmentId: stale.id, assigneeType: "USER", assigneeId: manager.user.id, assignedAt: monthsAgo(20) } });
    await closedCampaign("T1", monthsAgo(4), [[retired.id, false], [lost.id, false]]);
    await closedCampaign("T2", monthsAgo(1), [[retired.id, false], [lost.id, false]]);
    const ids = (await ghosts()).body.data.map((g: { equipmentId: string }) => g.equipmentId);
    expect(ids).toEqual([lost.id, stale.id]);
  });

  it("droits : l'auditeur et le responsable lisent, l'employé reçoit 403, sans jeton 401", async () => {
    const auditor = await createUserWithToken(t, "AUDITEUR");
    const employee = await createUserWithToken(t, "EMPLOYE");
    expect((await ghosts(auditor.token)).status).toBe(200);
    expect((await ghosts(employee.token)).status).toBe(403);
    expect((await t.api.get("/inventories/ghosts")).status).toBe(401);
  });

  it("le tableau de bord expose le compteur aux rôles qui lisent les inventaires, et pas aux autres", async () => {
    const lost = await createEquipment(t, categoryId);
    await closedCampaign("T1", monthsAgo(4), [[lost.id, false]]);
    await closedCampaign("T2", monthsAgo(1), [[lost.id, false]]);
    const employee = await createUserWithToken(t, "EMPLOYE");
    const asManager = await t.api.get("/dashboard/kpis").set(bearer(manager.token));
    expect(asManager.body.data.inventories.ghostEquipments).toBe(1);
    const asEmployee = await t.api.get("/dashboard/kpis").set(bearer(employee.token));
    expect(asEmployee.status).toBe(200);
    expect(asEmployee.body.data.inventories).not.toHaveProperty("ghostEquipments");
  });

  it("la route statique n'est pas lue comme un identifiant de campagne", async () => {
    expect((await ghosts()).status).toBe(200);
    expect((await t.api.get("/inventories/pas-un-uuid").set(bearer(manager.token))).status).toBe(400);
  });
});
