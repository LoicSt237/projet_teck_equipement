import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bearer,
  buildTestApp,
  createCategory,
  createEquipment,
  createUserWithToken,
  type TestApp,
} from "./app-helpers";
import { resetDb } from "./helpers";

describe("affectations sur une vraie base", () => {
  let t: TestApp;
  let manager: { token: string };
  let beneficiary: { user: { id: string } };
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
    beneficiary = await createUserWithToken(t, "EMPLOYE");
    categoryId = (await createCategory(t)).id;
  });

  const assign = (equipmentId: string, userId = beneficiary.user.id) =>
    t.api.post("/assignments").set(bearer(manager.token)).send({ equipmentId, assigneeType: "USER", assigneeId: userId });

  const statusOf = async (id: string) => (await t.db.equipment.findUniqueOrThrow({ where: { id } })).status;

  describe("affectation groupée tout ou rien (7.1)", () => {
    it("un lot avec un équipement indisponible n'en modifie aucun", async () => {
      const a = await createEquipment(t, categoryId);
      const taken = await createEquipment(t, categoryId, { status: "RETIRED" });
      const c = await createEquipment(t, categoryId);

      const res = await t.api
        .post("/assignments/bulk")
        .set(bearer(manager.token))
        .send({ equipmentIds: [a.id, taken.id, c.id], assigneeType: "USER", assigneeId: beneficiary.user.id });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("BULK_ASSIGNMENT_REFUSED");
      expect(res.body.error.details.refused).toEqual([expect.objectContaining({ equipmentId: taken.id, code: "EQUIPMENT_NOT_AVAILABLE" })]);
      expect(await t.db.assignment.count()).toBe(0);
      expect(await statusOf(a.id)).toBe("AVAILABLE");
      expect(await statusOf(c.id)).toBe("AVAILABLE");
      expect(await statusOf(taken.id)).toBe("RETIRED");
    });

    it("un lot valide affecte tout et passe tous les équipements à ASSIGNED", async () => {
      const items = await Promise.all([createEquipment(t, categoryId), createEquipment(t, categoryId), createEquipment(t, categoryId)]);
      const res = await t.api
        .post("/assignments/bulk")
        .set(bearer(manager.token))
        .send({ equipmentIds: items.map((e) => e.id), assigneeType: "USER", assigneeId: beneficiary.user.id });
      expect(res.status).toBe(201);
      expect(res.body.data.count).toBe(3);
      for (const e of items) expect(await statusOf(e.id)).toBe("ASSIGNED");
      expect(await t.db.assignment.count({ where: { status: "ACTIVE" } })).toBe(3);
      // Une seule entrée d'audit pour l'opération groupée, avec les trois équipements.
      const logs = await t.db.auditLog.findMany({ where: { action: "ASSIGNMENTS_CREATED" } });
      expect(logs).toHaveLength(1);
      expect((logs[0]!.metadata as { equipmentIds: string[] }).equipmentIds.sort()).toEqual(items.map((e) => e.id).sort());
    });

    it("un équipement inexistant dans le lot annule tout", async () => {
      const a = await createEquipment(t, categoryId);
      const res = await t.api
        .post("/assignments/bulk")
        .set(bearer(manager.token))
        .send({ equipmentIds: [a.id, "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10"], assigneeType: "USER", assigneeId: beneficiary.user.id });
      expect(res.status).toBe(409);
      expect(await statusOf(a.id)).toBe("AVAILABLE");
    });
  });

  describe("une seule affectation active, même en concurrence (spec equipment-assignment)", () => {
    it("deux requêtes simultanées sur le même équipement : une réussit, l'autre est refusée", async () => {
      const e = await createEquipment(t, categoryId);
      const other = await createUserWithToken(t, "EMPLOYE", "autre");
      const [r1, r2] = await Promise.all([assign(e.id), assign(e.id, other.user.id)]);
      expect([r1.status, r2.status].sort()).toEqual([201, 409]);
      expect(await t.db.assignment.count({ where: { equipmentId: e.id, status: "ACTIVE" } })).toBe(1);
      expect(await statusOf(e.id)).toBe("ASSIGNED");
    });

    it("dix requêtes simultanées : exactement une affectation", async () => {
      const e = await createEquipment(t, categoryId);
      const results = await Promise.all(Array.from({ length: 10 }, () => assign(e.id)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(9);
      expect(await t.db.assignment.count({ where: { equipmentId: e.id, status: "ACTIVE" } })).toBe(1);
    });
  });

  describe("transfert et retour de bout en bout", () => {
    it("transfert : l'ancienne devient TRANSFERRED, une nouvelle ACTIVE existe, l'équipement reste ASSIGNED", async () => {
      const e = await createEquipment(t, categoryId);
      const created = await assign(e.id);
      const target = await createUserWithToken(t, "EMPLOYE", "destinataire");

      const res = await t.api
        .post(`/assignments/${created.body.data.id}/transfer`)
        .set(bearer(manager.token))
        .send({ toUserId: target.user.id, reason: "Mutation" });
      expect(res.status).toBe(200);
      expect(res.body.data.assigneeId).toBe(target.user.id);

      const old = await t.db.assignment.findUniqueOrThrow({ where: { id: created.body.data.id } });
      expect(old.status).toBe("TRANSFERRED");
      expect(await t.db.assignment.count({ where: { equipmentId: e.id, status: "ACTIVE" } })).toBe(1);
      expect(await t.db.transfer.count({ where: { fromAssignmentId: old.id, toUserId: target.user.id, reason: "Mutation" } })).toBe(1);
      expect(await statusOf(e.id)).toBe("ASSIGNED");

      // L'affectation d'origine n'est plus active : un nouveau transfert est refusé.
      const again = await t.api.post(`/assignments/${old.id}/transfer`).set(bearer(manager.token)).send({ toUserId: beneficiary.user.id });
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe("ASSIGNMENT_NOT_ACTIVE");
    });

    it("retour en bon état : AVAILABLE ; endommagé : IN_MAINTENANCE ; double retour refusé", async () => {
      const good = await createEquipment(t, categoryId);
      const bad = await createEquipment(t, categoryId);
      const a1 = await assign(good.id);
      const a2 = await assign(bad.id);

      const r1 = await t.api.post(`/assignments/${a1.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "GOOD" });
      const r2 = await t.api.post(`/assignments/${a2.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "DAMAGED", notes: "écran fissuré" });
      expect([r1.status, r2.status]).toEqual([200, 200]);
      expect(await statusOf(good.id)).toBe("AVAILABLE");
      expect(await statusOf(bad.id)).toBe("IN_MAINTENANCE");

      const dup = await t.api.post(`/assignments/${a1.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "GOOD" });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe("ASSIGNMENT_ALREADY_RETURNED");
      expect(await t.db.return.count({ where: { assignmentId: a1.body.data.id } })).toBe(1);
    });

    it("après un retour, l'équipement peut être affecté de nouveau", async () => {
      const e = await createEquipment(t, categoryId);
      const first = await assign(e.id);
      await t.api.post(`/assignments/${first.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "GOOD" });
      const second = await assign(e.id);
      expect(second.status).toBe(201);
      expect(await t.db.assignment.count({ where: { equipmentId: e.id } })).toBe(2);
    });
  });

  describe("vérificateur d'affectations actives branché dans app.ts (7.3)", () => {
    it("la suppression d'un utilisateur affecté est refusée", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const e = await createEquipment(t, categoryId);
      await assign(e.id);

      const res = await t.api.delete(`/users/${beneficiary.user.id}`).set(bearer(admin.token));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("USER_HAS_ACTIVE_ASSIGNMENTS");
      expect(await t.db.user.count({ where: { id: beneficiary.user.id } })).toBe(1);
    });

    it("la suppression d'un département ou d'un poste affecté est refusée", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const department = await t.db.department.create({ data: { name: `Dept ${Date.now()}` } });
      const position = await t.db.position.create({ data: { name: "Chef", departmentId: department.id } });
      const e1 = await createEquipment(t, categoryId);
      const e2 = await createEquipment(t, categoryId);
      await t.api.post("/assignments").set(bearer(manager.token)).send({ equipmentId: e1.id, assigneeType: "DEPARTMENT", assigneeId: department.id });

      const dept = await t.api.delete(`/departments/${department.id}`).set(bearer(admin.token));
      expect(dept.status).toBe(409);
      expect(dept.body.error.code).toBe("DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS");

      // Une affectation au poste bloque aussi la suppression du poste, puis celle de son département.
      await t.api.post("/assignments").set(bearer(manager.token)).send({ equipmentId: e2.id, assigneeType: "POSITION", assigneeId: position.id });
      const pos = await t.api.delete(`/positions/${position.id}`).set(bearer(admin.token));
      expect(pos.status).toBe(409);
      expect(pos.body.error.code).toBe("POSITION_HAS_ACTIVE_ASSIGNMENTS");
    });

    it("la suppression d'un département redevient possible après le retour de l'équipement", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const department = await t.db.department.create({ data: { name: `Dept ${Date.now()}` } });
      const e = await createEquipment(t, categoryId);
      const a = await t.api.post("/assignments").set(bearer(manager.token)).send({ equipmentId: e.id, assigneeType: "DEPARTMENT", assigneeId: department.id });
      await t.api.post(`/assignments/${a.body.data.id}/return`).set(bearer(manager.token)).send({ condition: "GOOD" });
      const res = await t.api.delete(`/departments/${department.id}`).set(bearer(admin.token));
      expect(res.status).toBe(200);
    });

    it("la suppression d'un équipement affecté est refusée", async () => {
      const admin = await createUserWithToken(t, "ADMIN");
      const e = await createEquipment(t, categoryId);
      await assign(e.id);
      const res = await t.api.delete(`/equipments/${e.id}`).set(bearer(admin.token));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EQUIPMENT_HAS_ACTIVE_ASSIGNMENT");
    });
  });

  describe("résumé et consultation", () => {
    it("le résumé compte une entrée par équipement affecté, avec le nom du bénéficiaire", async () => {
      const e1 = await createEquipment(t, categoryId);
      const e2 = await createEquipment(t, categoryId);
      await createEquipment(t, categoryId);
      await assign(e1.id);
      await assign(e2.id);
      const res = await t.api.get("/assignments/active-summary").set(bearer(manager.token));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data[0].assigneeName).toContain("employe");
    });
  });
});
