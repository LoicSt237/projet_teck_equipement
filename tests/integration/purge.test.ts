import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createEquipment, createUserWithToken, PASSWORD, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("POST /…/purge : vidage des listes", () => {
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

  const purge = (list: string, token: string, password: string = PASSWORD) => t.api.post(`/${list}/purge`).set(bearer(token)).send({ password });
  const lastAudit = (action: string) => t.db.auditLog.findFirst({ where: { action }, orderBy: { createdAt: "desc" } });

  describe("garde commune", () => {
    it.each(["equipments", "categories", "users", "departments", "positions"])("%s : sans jeton → 401, rôle non ADMIN → 403 (rien n'est supprimé)", async (list) => {
      const manager = await createUserWithToken(t, "RESPONSABLE");
      await createCategory(t);
      expect((await t.api.post(`/${list}/purge`).send({ password: PASSWORD })).status).toBe(401);
      expect((await purge(list, manager.token)).status).toBe(403);
      expect(await t.db.category.count()).toBe(1);
    });

    it("mot de passe faux → 401 INVALID_PASSWORD et rien n'est supprimé ; corps sans mot de passe → 400", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      await createCategory(t);
      const wrong = await purge("categories", admin.token, "faux-mot-de-passe");
      expect(wrong.status).toBe(401);
      expect(wrong.body.error.code).toBe("INVALID_PASSWORD");
      expect(await t.db.category.count()).toBe(1);
      const missing = await t.api.post("/categories/purge").set(bearer(admin.token)).send({});
      expect(missing.status).toBe(400);
      expect(missing.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("équipements", () => {
    it("supprime les équipements ET leurs affectations, retours, transferts et lignes d'inventaire", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const category = await createCategory(t);
      const free = await createEquipment(t, category.id);
      const assigned = await createEquipment(t, category.id, { status: "ASSIGNED" });
      const returned = await createEquipment(t, category.id);
      await t.db.assignment.create({ data: { equipmentId: assigned.id, assigneeType: "USER", assigneeId: admin.user.id } });
      const ended = await t.db.assignment.create({ data: { equipmentId: returned.id, assigneeType: "USER", assigneeId: admin.user.id, status: "RETURNED", endedAt: new Date() } });
      await t.db.return.create({ data: { assignmentId: ended.id, returnedById: admin.user.id, condition: "GOOD" } });
      const inventory = await t.db.inventory.create({ data: { title: "Campagne" } });
      await t.db.inventoryItem.create({ data: { inventoryId: inventory.id, equipmentId: free.id } });

      const res = await purge("equipments", admin.token);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ deletedCount: 3 });
      expect(await t.db.equipment.count()).toBe(0);
      expect(await t.db.assignment.count()).toBe(0);
      expect(await t.db.return.count()).toBe(0);
      expect(await t.db.inventoryItem.count()).toBe(0);
      expect(await t.db.category.count()).toBe(1);
      expect(await t.db.inventory.count()).toBe(1);
    });

    it("trace l'audit avec le nombre supprimé, sans mot de passe", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      await createEquipment(t, (await createCategory(t)).id);
      await purge("equipments", admin.token);
      const entry = await lastAudit("EQUIPMENT_LIST_PURGED");
      expect(entry).toMatchObject({ module: "equipment", actorId: admin.user.id, metadata: { deletedCount: 1 } });
      expect(JSON.stringify(entry)).not.toContain(PASSWORD);
    });
  });

  describe("catégories", () => {
    it("refusées (409) tant qu'il reste des équipements, avec leur nombre", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const category = await createCategory(t);
      await createEquipment(t, category.id);
      await createEquipment(t, category.id);
      const res = await purge("categories", admin.token);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("CATEGORY_LIST_HAS_EQUIPMENTS");
      expect(res.body.error.details).toEqual({ equipments: 2 });
      expect(await t.db.category.count()).toBe(1);
    });

    it("supprime toutes les catégories quand il n'y a plus d'équipement", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      await createCategory(t);
      await createCategory(t);
      const res = await purge("categories", admin.token);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ deletedCount: 2 });
      expect(await t.db.category.count()).toBe(0);
    });
  });

  describe("utilisateurs", () => {
    it("conserve les ADMIN et le compte connecté, supprime les autres avec leurs jetons", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const otherAdmin = await createUserWithToken(t, "ADMIN", "autre-admin");
      const manager = await createUserWithToken(t, "RESPONSABLE");
      const employee = await createUserWithToken(t, "EMPLOYE");
      const res = await purge("users", admin.token);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ deletedCount: 2 });
      const left = (await t.db.user.findMany({ select: { id: true } })).map((u) => u.id).sort();
      expect(left).toEqual([admin.user.id, otherAdmin.user.id].sort());
      expect(await t.db.refreshToken.count({ where: { userId: { in: [manager.user.id, employee.user.id] } } })).toBe(0);
    });

    it("supprime aussi les transferts reçus par un utilisateur supprimé (clé étrangère restreinte)", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const employee = await createUserWithToken(t, "EMPLOYE");
      const equipment = await createEquipment(t, (await createCategory(t)).id);
      const from = await t.db.assignment.create({ data: { equipmentId: equipment.id, assigneeType: "USER", assigneeId: admin.user.id, status: "TRANSFERRED", endedAt: new Date() } });
      const to = await t.db.assignment.create({ data: { equipmentId: equipment.id, assigneeType: "USER", assigneeId: admin.user.id, status: "RETURNED", endedAt: new Date() } });
      await t.db.transfer.create({ data: { fromAssignmentId: from.id, toAssignmentId: to.id, fromUserId: admin.user.id, toUserId: employee.user.id } });
      const res = await purge("users", admin.token);
      expect(res.status).toBe(200);
      expect(await t.db.transfer.count()).toBe(0);
      expect(await t.db.assignment.count()).toBe(2);
    });

    it("refusés (409) si un utilisateur à supprimer détient du matériel ; rien n'est supprimé", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const employee = await createUserWithToken(t, "EMPLOYE");
      const equipment = await createEquipment(t, (await createCategory(t)).id, { status: "ASSIGNED" });
      await t.db.assignment.create({ data: { equipmentId: equipment.id, assigneeType: "USER", assigneeId: employee.user.id } });
      const res = await purge("users", admin.token);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("USER_LIST_HAS_ACTIVE_ASSIGNMENTS");
      expect(res.body.error.details).toEqual({ activeAssignments: 1 });
      expect(await t.db.user.count()).toBe(2);
    });
  });

  describe("départements et postes", () => {
    it("départements : supprime aussi les postes et détache les utilisateurs", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const department = await t.db.department.create({ data: { name: "Informatique" } });
      const position = await t.db.position.create({ data: { name: "Technicien", departmentId: department.id } });
      await t.db.user.update({ where: { id: admin.user.id }, data: { departmentId: department.id, positionId: position.id } });
      const res = await purge("departments", admin.token);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ deletedCount: 1 });
      expect(await t.db.position.count()).toBe(0);
      expect(await t.db.user.findUnique({ where: { id: admin.user.id } })).toMatchObject({ departmentId: null, positionId: null });
      expect((await lastAudit("DEPARTMENT_LIST_PURGED"))?.module).toBe("organization");
    });

    it("départements refusés (409) si une affectation active vise un département ou un poste", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const department = await t.db.department.create({ data: { name: "Logistique" } });
      const position = await t.db.position.create({ data: { name: "Magasinier", departmentId: department.id } });
      const equipment = await createEquipment(t, (await createCategory(t)).id, { status: "ASSIGNED" });
      await t.db.assignment.create({ data: { equipmentId: equipment.id, assigneeType: "POSITION", assigneeId: position.id } });
      const res = await purge("departments", admin.token);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("DEPARTMENT_LIST_HAS_ACTIVE_ASSIGNMENTS");
      expect(await t.db.department.count()).toBe(1);
      expect(await t.db.position.count()).toBe(1);
    });

    it("postes : supprimés en gardant les départements ; refusés (409) si une affectation active vise un poste", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const department = await t.db.department.create({ data: { name: "Finance" } });
      const position = await t.db.position.create({ data: { name: "Comptable", departmentId: department.id } });
      const equipment = await createEquipment(t, (await createCategory(t)).id, { status: "ASSIGNED" });
      const assignment = await t.db.assignment.create({ data: { equipmentId: equipment.id, assigneeType: "POSITION", assigneeId: position.id } });
      const refused = await purge("positions", admin.token);
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe("POSITION_LIST_HAS_ACTIVE_ASSIGNMENTS");
      await t.db.assignment.update({ where: { id: assignment.id }, data: { status: "RETURNED", endedAt: new Date() } });
      const res = await purge("positions", admin.token);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ deletedCount: 1 });
      expect(await t.db.department.count()).toBe(1);
    });
  });
});
