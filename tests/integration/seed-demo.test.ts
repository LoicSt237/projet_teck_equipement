import bcrypt from "bcrypt";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEMO_USERS, seedDemo } from "../../src/scripts/seed-demo";
import { resetDb, testClient } from "./helpers";

const env = { NODE_ENV: "test", BCRYPT_ROUNDS: "4" } as NodeJS.ProcessEnv;

async function counts(db: PrismaClient) {
  const [users, equipments, assignments, inventories, items, auditLogs, categories, departments] = await Promise.all([
    db.user.count(),
    db.equipment.count(),
    db.assignment.count(),
    db.inventory.count(),
    db.inventoryItem.count(),
    db.auditLog.count(),
    db.category.count(),
    db.department.count(),
  ]);
  return { users, equipments, assignments, inventories, items, auditLogs, categories, departments };
}

describe("seed de démonstration", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = testClient();
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(db);
  });

  it("crée un compte par rôle, des équipements dans plusieurs statuts et un inventaire", async () => {
    await seedDemo(db, env);
    const roles = new Set((await db.user.findMany({ select: { role: true } })).map((u) => u.role));
    expect(roles).toEqual(new Set(["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"]));
    const statuses = new Set((await db.equipment.findMany({ select: { status: true } })).map((e) => e.status));
    expect(statuses.size).toBeGreaterThanOrEqual(4);
    expect(await db.inventory.count()).toBe(1);
    expect(await db.auditLog.count()).toBeGreaterThan(0);
  });

  it("les dates d'ajout sont étalées sur plusieurs mois (de quoi tester tri et période)", async () => {
    await seedDemo(db, env);
    const first = await db.equipment.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const last = await db.equipment.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(last.createdAt.getTime() - first.createdAt.getTime()).toBeGreaterThan(90 * 86_400_000);
  });

  it("chaque équipement « affecté » a exactement une affectation active, les autres aucune", async () => {
    await seedDemo(db, env);
    const equipments = await db.equipment.findMany({ include: { assignments: { where: { status: "ACTIVE" } } } });
    for (const e of equipments) expect(e.assignments).toHaveLength(e.status === "ASSIGNED" ? 1 : 0);
  });

  it("les mots de passe de démonstration permettent la connexion (hachés, jamais en clair)", async () => {
    await seedDemo(db, env);
    const user = await db.user.findUniqueOrThrow({ where: { email: DEMO_USERS[0].email } });
    expect(user.passwordHash).not.toContain("Demo!2026pass");
    expect(await bcrypt.compare("Demo!2026pass", user.passwordHash)).toBe(true);
  });

  it("DEMO_PASSWORD remplace le mot de passe par défaut", async () => {
    await seedDemo(db, { ...env, DEMO_PASSWORD: "Autre!Passe2026" });
    const user = await db.user.findUniqueOrThrow({ where: { email: DEMO_USERS[1].email } });
    expect(await bcrypt.compare("Autre!Passe2026", user.passwordHash)).toBe(true);
  });

  it("rejeu : aucun doublon, aucune ligne en plus", async () => {
    await seedDemo(db, env);
    const before = await counts(db);
    const second = await seedDemo(db, env);
    expect(await counts(db)).toEqual(before);
    expect(second.created).toEqual({ users: 0, equipments: 0, assignments: 0, inventories: 0, auditLogs: 0 });
  });

  it("rejeu après suppression d'un équipement : il est recréé sans toucher au reste", async () => {
    await seedDemo(db, env);
    const before = await counts(db);
    const victim = await db.equipment.findFirstOrThrow({ where: { assignments: { none: {} }, inventoryItems: { none: {} } } });
    await db.equipment.delete({ where: { id: victim.id } });
    await seedDemo(db, env);
    expect((await counts(db)).equipments).toBe(before.equipments);
  });

  it("refuse de s'exécuter en production et n'écrit rien", async () => {
    await expect(seedDemo(db, { ...env, NODE_ENV: "production" })).rejects.toThrow(/production/);
    expect(await counts(db)).toEqual({ users: 0, equipments: 0, assignments: 0, inventories: 0, items: 0, auditLogs: 0, categories: 0, departments: 0 });
  });

  it("refuse un mot de passe de démonstration trop court", async () => {
    await expect(seedDemo(db, { ...env, DEMO_PASSWORD: "court" })).rejects.toThrow(/DEMO_PASSWORD/);
    expect(await db.user.count()).toBe(0);
  });
});
