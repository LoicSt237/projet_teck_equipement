import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bearer, buildTestApp, createUserWithToken, PASSWORD, type TestApp } from "./app-helpers";
import { resetDb } from "./helpers";

const NEW_PASSWORD = "NouveauSecret!2026";

describe("PATCH /auth/password", () => {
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

  const login = (email: string, password: string) => t.api.post("/auth/login").send({ email, password });

  it("succès : le nouveau mot de passe permet de se connecter, l'ancien ne fonctionne plus", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    const res = await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ changed: true });
    expect((await login(u.user.email, NEW_PASSWORD)).status).toBe(200);
    const old = await login(u.user.email, PASSWORD);
    expect(old.status).toBe(401);
    expect(old.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("révoque les autres sessions et garde celle dont le jeton est fourni", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    const other = (await login(u.user.email, PASSWORD)).body.data.refreshToken as string;
    const res = await t.api
      .patch("/auth/password")
      .set(bearer(u.token))
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD, refreshToken: u.refreshToken });
    expect(res.status).toBe(200);
    expect((await t.api.post("/auth/refresh").send({ refreshToken: other })).status).toBe(401);
    expect((await t.api.post("/auth/refresh").send({ refreshToken: u.refreshToken })).status).toBe(200);
  });

  it("sans jeton de session fourni, toutes les sessions sont révoquées", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect((await t.api.post("/auth/refresh").send({ refreshToken: u.refreshToken })).status).toBe(401);
  });

  it("mot de passe actuel faux : 401 INVALID_CURRENT_PASSWORD et rien ne change", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    const res = await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: "faux-mot-de-passe", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect((await login(u.user.email, PASSWORD)).status).toBe(200);
    expect((await login(u.user.email, NEW_PASSWORD)).status).toBe(401);
  });

  it("nouveau mot de passe trop faible : 400 VALIDATION_ERROR avec le champ", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    const res = await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: "court" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: "body.newPassword" })]));
    expect((await login(u.user.email, PASSWORD)).status).toBe(200);
  });

  it("nouveau mot de passe identique à l'actuel : refusé", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    const res = await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.error.details)).toContain("différent");
  });

  it("champs manquants : 400", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    expect((await t.api.patch("/auth/password").set(bearer(u.token)).send({})).status).toBe(400);
    expect((await t.api.patch("/auth/password").set(bearer(u.token)).send({ newPassword: NEW_PASSWORD })).status).toBe(400);
  });

  it("sans jeton ou avec un jeton invalide : 401", async () => {
    expect((await t.api.patch("/auth/password").send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(401);
    expect((await t.api.patch("/auth/password").set(bearer("pas-un-jeton")).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(401);
  });

  it("l'opération est journalisée sans aucun mot de passe", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: "faux-mot-de-passe", newPassword: NEW_PASSWORD });
    await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    const logs = await t.db.auditLog.findMany({ where: { action: { in: ["PASSWORD_CHANGED", "PASSWORD_CHANGE_FAILED"] } } });
    expect(logs.map((l) => l.action).sort()).toEqual(["PASSWORD_CHANGED", "PASSWORD_CHANGE_FAILED"]);
    const dump = JSON.stringify(logs);
    for (const secret of [PASSWORD, NEW_PASSWORD, "faux-mot-de-passe"]) expect(dump).not.toContain(secret);
    expect(logs.every((l) => l.actorId === u.user.id)).toBe(true);
  });

  it("un compte désactivé ne peut pas changer son mot de passe avec un ancien jeton d'accès", async () => {
    const u = await createUserWithToken(t, "EMPLOYE");
    await t.db.user.update({ where: { id: u.user.id }, data: { isActive: false } });
    const res = await t.api.patch("/auth/password").set(bearer(u.token)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
    expect((await t.db.user.findUniqueOrThrow({ where: { id: u.user.id } })).passwordHash).not.toContain(NEW_PASSWORD);
  });
});
