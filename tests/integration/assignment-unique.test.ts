import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb, testClient } from "./helpers";

describe("index unique partiel Assignment(equipmentId) WHERE status = 'ACTIVE'", () => {
  let db: PrismaClient;
  let equipmentId: string;
  let userId: string;

  beforeAll(() => {
    db = testClient();
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await resetDb(db);
    const category = await db.category.create({ data: { name: "Laptop", nameKey: "laptop" } });
    const equipment = await db.equipment.create({
      data: { name: "Portable", serialNumber: "SN-001", categoryId: category.id },
    });
    const user = await db.user.create({
      data: { email: "a@b.c", passwordHash: "x", firstName: "A", lastName: "B" },
    });
    equipmentId = equipment.id;
    userId = user.id;
  });

  const assign = (status: "ACTIVE" | "RETURNED" | "TRANSFERRED" = "ACTIVE") =>
    db.assignment.create({ data: { equipmentId, assigneeType: "USER", assigneeId: userId, status } });

  it("refuse une seconde affectation active du même équipement", async () => {
    await assign("ACTIVE");
    await expect(assign("ACTIVE")).rejects.toMatchObject({ code: "P2002" });
    expect(await db.assignment.count({ where: { equipmentId, status: "ACTIVE" } })).toBe(1);
  });

  it("refuse deux insertions simultanées : une seule réussit", async () => {
    const results = await Promise.allSettled([assign("ACTIVE"), assign("ACTIVE")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });

  it("autorise de l'historique inactif en plus d'une affectation active", async () => {
    await assign("RETURNED");
    await assign("TRANSFERRED");
    await assign("ACTIVE");
    expect(await db.assignment.count({ where: { equipmentId } })).toBe(3);
  });

  it("autorise une nouvelle affectation active une fois l'ancienne retournée", async () => {
    const first = await assign("ACTIVE");
    await db.assignment.update({ where: { id: first.id }, data: { status: "RETURNED" } });
    await expect(assign("ACTIVE")).resolves.toBeDefined();
  });
});
