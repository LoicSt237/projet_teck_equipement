import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createCategory, createUserWithToken, PASSWORD, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

describe("journal d'audit sur une vraie base", () => {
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

  it("un journal vide est renvoyé vide, sans entrée d'exemple", async () => {
    const auditor = await createUserWithToken(t, "AUDITEUR");
    await t.db.auditLog.deleteMany(); // la connexion de l'auditeur a déjà écrit une entrée
    const res = await t.api.get("/audit-logs").set(bearer(auditor.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it("une création d'équipement par l'API consigne EQUIPMENT_CREATED avec l'auteur", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    const category = await createCategory(t);
    const created = await t.api
      .post("/equipments")
      .set(bearer(admin.token))
      .send({ name: "Portable", serialNumber: "SN-AUDIT-1", categoryId: category.id });
    expect(created.status).toBe(201);

    const res = await t.api.get("/audit-logs?search=EQUIPMENT_CREATED").set(bearer(admin.token));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      action: "EQUIPMENT_CREATED",
      entityId: created.body.data.id,
      actorId: admin.user.id,
      module: "equipment",
      actorName: expect.stringContaining("admin"),
    });
  });

  it("un échec de connexion est consigné sans le mot de passe", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    await t.api.post("/auth/login").send({ email: admin.user.email, password: "MotDePasseTresSecret" });
    const logs = await t.db.auditLog.findMany({ where: { action: "LOGIN_FAILED" } });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs[0])).not.toContain("MotDePasseTresSecret");
    expect(JSON.stringify(logs[0])).not.toContain(PASSWORD);
  });

  it("un changement de rôle consigne l'utilisateur, l'ancien et le nouveau rôle, et l'auteur", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    const target = await createUserWithToken(t, "EMPLOYE", "cible");
    await t.api.patch(`/users/${target.user.id}/role`).set(bearer(admin.token)).send({ role: "RESPONSABLE" });
    const log = await t.db.auditLog.findFirstOrThrow({ where: { action: "USER_ROLE_CHANGED" } });
    expect(log).toMatchObject({ entityId: target.user.id, actorId: admin.user.id, metadata: { from: "EMPLOYE", to: "RESPONSABLE" } });
  });

  it("l'échec de l'audit n'empêche pas la création de l'équipement", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    const category = await createCategory(t);
    // Rend l'écriture du journal impossible sans toucher au reste du schéma.
    await t.db.$executeRawUnsafe(`ALTER TABLE "AuditLog" ADD CONSTRAINT "audit_bloque" CHECK (false) NOT VALID`);
    try {
      const res = await t.api.post("/equipments").set(bearer(admin.token)).send({ name: "Portable", serialNumber: "SN-NOAUDIT", categoryId: category.id });
      expect(res.status).toBe(201);
      expect(await t.db.equipment.count({ where: { serialNumber: "SN-NOAUDIT" } })).toBe(1);
      expect(t.logger.error).toHaveBeenCalled();
    } finally {
      await t.db.$executeRawUnsafe(`ALTER TABLE "AuditLog" DROP CONSTRAINT "audit_bloque"`);
    }
  });

  it("filtre par catégorie (module), par texte et par date", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    const old = await t.db.auditLog.create({
      data: { action: "OLD_ACTION", module: "equipment", createdAt: new Date("2024-01-15T12:00:00Z") },
    });
    const byCategory = await t.api.get("/audit-logs?category=auth").set(bearer(admin.token));
    expect(byCategory.body.data.length).toBeGreaterThan(0);
    expect(byCategory.body.data.every((l: { module: string }) => l.module === "auth")).toBe(true);

    const byDate = await t.api.get("/audit-logs?date=2024-01-15").set(bearer(admin.token));
    expect(byDate.body.data.map((l: { id: string }) => l.id)).toEqual([old.id]);
    const otherDay = await t.api.get("/audit-logs?date=2024-01-16").set(bearer(admin.token));
    expect(otherDay.body.data).toEqual([]);
  });

  it("trie du plus récent au plus ancien", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    await t.db.auditLog.createMany({
      data: [
        { action: "A", module: "equipment", createdAt: new Date("2024-01-01T00:00:00Z") },
        { action: "B", module: "equipment", createdAt: new Date("2025-01-01T00:00:00Z") },
      ],
    });
    const res = await t.api.get("/audit-logs?category=equipment").set(bearer(admin.token));
    expect(res.body.data.map((l: { action: string }) => l.action)).toEqual(["B", "A"]);
  });

  it("résumé de compteurs, lecture d'une entrée par identifiant", async () => {
    const auditor = await createUserWithToken(t, "AUDITEUR");
    const summary = await t.api.get("/audit-logs/summary").set(bearer(auditor.token));
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({ total: expect.any(Number), today: expect.any(Number), byModule: expect.any(Object) });
    const one = await t.db.auditLog.findFirstOrThrow();
    const res = await t.api.get(`/audit-logs/${one.id}`).set(bearer(auditor.token));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(one.id);
  });

  it("droits : AUDITEUR et RESPONSABLE lisent, EMPLOYE reçoit 403, sans jeton 401", async () => {
    const auditor = await createUserWithToken(t, "AUDITEUR");
    const manager = await createUserWithToken(t, "RESPONSABLE");
    const employee = await createUserWithToken(t, "EMPLOYE");
    expect((await t.api.get("/audit-logs").set(bearer(auditor.token))).status).toBe(200);
    expect((await t.api.get("/audit-logs").set(bearer(manager.token))).status).toBe(200);
    expect((await t.api.get("/audit-logs").set(bearer(employee.token))).status).toBe(403);
    expect((await t.api.get("/audit-logs")).status).toBe(401);
  });

  it("aucune écriture, modification ni suppression possible par l'API", async () => {
    const admin = await createUserWithToken(t, "ADMIN");
    const one = await t.db.auditLog.findFirstOrThrow();
    const write = await t.api.post("/audit-logs").set(bearer(admin.token)).send({ action: "FAUSSE_ACTION", module: "auth" });
    const edit = await t.api.patch(`/audit-logs/${one.id}`).set(bearer(admin.token)).send({ action: "X" });
    const remove = await t.api.delete(`/audit-logs/${one.id}`).set(bearer(admin.token));
    expect([write.status, edit.status, remove.status]).toEqual([404, 404, 404]);
    expect(await t.db.auditLog.count({ where: { action: "FAUSSE_ACTION" } })).toBe(0);
    expect(await t.db.auditLog.count({ where: { id: one.id } })).toBe(1);
  });
});
