import { describe, expect, it, vi } from "vitest";
import type { AppError } from "../../shared/errors";
import { createAuditQueryService } from "./audit.query";
import { auditWhere } from "./audit.repository";
import { auditListQuery } from "./audit.schemas";

const row = (extra: Record<string, unknown> = {}) => ({
  id: "l1",
  action: "EQUIPMENT_CREATED",
  module: "equipment",
  entity: "Equipment",
  entityId: "e1",
  actorId: "u1",
  actorName: null,
  metadata: null,
  createdAt: new Date("2026-11-03T10:00:00Z"),
  ...extra,
});

function setup(rows = [row()]) {
  const repository = {
    list: vi.fn().mockResolvedValue({ items: rows, total: rows.length }),
    findById: vi.fn().mockResolvedValue(rows[0] ?? null),
    summary: vi.fn().mockResolvedValue({ total: 1, today: 1, failedLoginsToday: 0, byModule: { equipment: 1 } }),
  };
  const resolve = vi.fn().mockResolvedValue(new Map([["u1", "Awa Diallo"]]));
  return { service: createAuditQueryService(repository as never, resolve), repository, resolve };
}

describe("consultation du journal", () => {
  it("renvoie un journal vide tel quel (aucune donnée fictive)", async () => {
    const { service, resolve } = setup([]);
    expect(await service.list({ page: 1, limit: 20, sortOrder: "desc" })).toEqual({ items: [], total: 0 });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("enrichit le nom de l'auteur en une seule résolution pour toute la page", async () => {
    const { service, resolve } = setup([row({ id: "a" }), row({ id: "b" }), row({ id: "c" })]);
    const { items } = await service.list({ page: 1, limit: 20, sortOrder: "desc" });
    expect(items.every((i) => i.actorName === "Awa Diallo")).toBe(true);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(["u1"]);
  });

  it("conserve le nom enregistré à l'écriture sans le résoudre", async () => {
    const { service, resolve } = setup([row({ actorName: "Nom figé" })]);
    const { items } = await service.list({ page: 1, limit: 20, sortOrder: "desc" });
    expect(items[0]?.actorName).toBe("Nom figé");
    expect(resolve).not.toHaveBeenCalled();
  });

  it("404 sur une entrée inconnue", async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(null);
    try {
      await service.get("x");
      throw new Error("aurait dû échouer");
    } catch (e) {
      expect((e as AppError).code).toBe("AUDIT_ENTRY_NOT_FOUND");
    }
  });
});

describe("filtres", () => {
  it("la requête impose le tri du plus récent au plus ancien", () => {
    expect(auditListQuery.parse({}).sortOrder).toBe("desc");
    expect(auditListQuery.safeParse({ sortOrder: "asc" }).success).toBe(false);
  });

  it("une date ne garde que les entrées de ce jour (UTC)", () => {
    const where = auditWhere({ date: "2026-11-03" });
    expect(where.createdAt).toEqual({ gte: new Date("2026-11-03T00:00:00.000Z"), lt: new Date("2026-11-04T00:00:00.000Z") });
  });

  it("le texte cherche dans l'action, l'entité, l'identifiant et l'auteur", () => {
    const where = auditWhere({ search: "equip" });
    expect(where.OR).toHaveLength(4);
  });

  it("la catégorie filtre sur le module d'origine ; une catégorie inconnue est refusée", () => {
    expect(auditWhere({ category: "auth" }).module).toBe("auth");
    expect(auditListQuery.safeParse({ category: "inconnue" }).success).toBe(false);
  });

  it("refuse une date mal formée", () => {
    expect(auditListQuery.safeParse({ date: "03/11/2026" }).success).toBe(false);
    expect(auditListQuery.safeParse({ date: "2026-11-03" }).success).toBe(true);
  });
});
