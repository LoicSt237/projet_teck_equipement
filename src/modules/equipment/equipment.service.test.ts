import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../shared/auth/middleware";
import type { AppError } from "../../shared/errors";
import { equipmentCreateSchema, equipmentUpdateSchema } from "./equipment.schemas";
import { createEquipmentService } from "./equipment.service";

const actor: AuthUser = { id: "admin-1", role: "ADMIN" };
const UUID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";
const UUID2 = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";

const record = (extra: Record<string, unknown> = {}) => ({
  id: "e1",
  name: "Portable",
  serialNumber: "SN-001",
  categoryId: UUID,
  supplierId: null,
  status: "AVAILABLE",
  condition: "FONCTIONNEL",
  purchasePrice: null,
  imageKey: null,
  commissionedAt: null,
  decommissionedAt: null,
  category: { id: UUID, name: "Laptop" },
  supplier: null,
  ...extra,
});

function setup(current: Record<string, unknown> | null = record(), opts: { active?: number; categoryCount?: number } = {}) {
  const repository = {
    list: vi.fn().mockResolvedValue({ items: [record()], total: 1 }),
    findById: vi.fn().mockResolvedValue(current),
    findManyByIds: vi.fn().mockResolvedValue(current ? [current] : []),
    findBySerial: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockImplementation(async (d: Record<string, unknown>) => record(d)),
    update: vi.fn().mockImplementation(async (_id: string, d: object) => record({ ...current, ...d })),
    remove: vi.fn().mockResolvedValue(undefined),
    setStatus: vi.fn().mockResolvedValue(undefined),
    findCategory: vi.fn().mockResolvedValue({ id: UUID, name: "Laptop", _count: { equipments: opts.categoryCount ?? 0 } }),
    findCategoryByKey: vi.fn().mockResolvedValue(null),
    createCategory: vi.fn().mockImplementation(async (d: object) => ({ id: "c1", ...d })),
    updateCategory: vi.fn().mockImplementation(async (_id: string, d: object) => ({ id: "c1", ...d })),
    deleteCategory: vi.fn().mockResolvedValue(undefined),
    listCategories: vi.fn().mockResolvedValue({ items: [{ id: "c1", name: "Laptop", _count: { equipments: 3 } }], total: 1 }),
    findSupplier: vi.fn().mockResolvedValue({ id: UUID2, name: "Dell" }),
    findSupplierByName: vi.fn().mockResolvedValue(null),
    countEquipmentOfSupplier: vi.fn().mockResolvedValue(0),
    createSupplier: vi.fn().mockImplementation(async (d: object) => ({ id: "s1", ...d })),
    updateSupplier: vi.fn().mockResolvedValue({ id: "s1" }),
    deleteSupplier: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const activeAssignments = {
    countActiveForAssignees: vi.fn().mockResolvedValue(0),
    countActiveForEquipment: vi.fn().mockResolvedValue(opts.active ?? 0),
  };
  const storage = { save: vi.fn().mockResolvedValue("equipment/new.png"), url: (k: string) => `http://files/${k}`, delete: vi.fn().mockResolvedValue(undefined) };
  const service = createEquipmentService({ repository: repository as never, audit, activeAssignments, storage });
  return { service, repository, audit, storage };
}

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as AppError).code;
  }
  return null;
};
const input = { name: "Portable", serialNumber: "SN-001", categoryId: UUID };

describe("schémas d'équipement", () => {
  it("exige un nom de 2 caractères et un numéro de série de 3 caractères minimum", () => {
    expect(equipmentCreateSchema.safeParse({ ...input, name: "A" }).success).toBe(false);
    expect(equipmentCreateSchema.safeParse({ ...input, serialNumber: "ab" }).success).toBe(false);
    expect(equipmentCreateSchema.safeParse(input).success).toBe(true);
  });

  it("refuse un statut ou un état inconnu", () => {
    expect(equipmentCreateSchema.safeParse({ ...input, status: "BROKEN" }).success).toBe(false);
    expect(equipmentCreateSchema.safeParse({ ...input, condition: "CASSE" }).success).toBe(false);
  });

  it("refuse une mise hors service antérieure à la mise en service, sur decommissionedAt", () => {
    const result = equipmentCreateSchema.safeParse({ ...input, commissionedAt: "2024-05-01", decommissionedAt: "2024-01-01" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["decommissionedAt"]);
  });

  it("accepte des dates cohérentes et une mise hors service le même jour", () => {
    expect(equipmentCreateSchema.safeParse({ ...input, commissionedAt: "2024-01-01", decommissionedAt: "2024-01-01" }).success).toBe(true);
  });

  it("refuse une modification vide", () => {
    expect(equipmentUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe("création", () => {
  it("crée avec le statut AVAILABLE et l'état FONCTIONNEL par défaut", async () => {
    const { service, repository } = setup();
    await service.create(input as never, actor);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ status: "AVAILABLE", condition: "FONCTIONNEL" }));
  });

  it("refuse un numéro de série en doublon (409)", async () => {
    const { service, repository } = setup();
    repository.findBySerial.mockResolvedValue({ id: "autre" });
    expect(await codeOf(service.create(input as never, actor))).toBe("SERIAL_NUMBER_ALREADY_EXISTS");
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("refuse une catégorie inexistante (404)", async () => {
    const { service, repository } = setup();
    repository.findCategory.mockResolvedValue(null);
    expect(await codeOf(service.create(input as never, actor))).toBe("CATEGORY_NOT_FOUND");
  });

  it("refuse un fournisseur inexistant (404)", async () => {
    const { service, repository } = setup();
    repository.findSupplier.mockResolvedValue(null);
    expect(await codeOf(service.create({ ...input, supplierId: UUID2 } as never, actor))).toBe("SUPPLIER_NOT_FOUND");
  });

  it("refuse de créer directement un équipement ASSIGNED", async () => {
    const { service } = setup();
    expect(await codeOf(service.create({ ...input, status: "ASSIGNED" } as never, actor))).toBe("VALIDATION_ERROR");
  });

  it("consigne EQUIPMENT_CREATED avec l'auteur", async () => {
    const { service, audit } = setup();
    await service.create(input as never, actor);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "EQUIPMENT_CREATED", actorId: "admin-1" }));
  });

  it("convertit une violation d'unicité concurrente en conflit", async () => {
    const { service, repository } = setup();
    repository.create.mockRejectedValue({ code: "P2002" });
    expect(await codeOf(service.create(input as never, actor))).toBe("SERIAL_NUMBER_ALREADY_EXISTS");
  });

  it("expose le prix en nombre et l'image par son URL", async () => {
    const { service, repository } = setup();
    repository.create.mockResolvedValue(record({ purchasePrice: "19500", imageKey: "equipment/a.png" }));
    const created = await service.create(input as never, actor);
    expect(created.purchasePrice).toBe(19500);
    expect(created.imageUrl).toBe("http://files/equipment/a.png");
    expect(created).not.toHaveProperty("imageKey");
  });
});

describe("statut et état", () => {
  it("refuse le passage manuel à ASSIGNED", async () => {
    const { service, repository } = setup();
    expect(await codeOf(service.update("e1", { status: "ASSIGNED" }, actor))).toBe("VALIDATION_ERROR");
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("un équipement affecté marqué NON_FONCTIONNEL garde le statut ASSIGNED", async () => {
    const { service, repository } = setup(record({ status: "ASSIGNED" }));
    await service.update("e1", { condition: "NON_FONCTIONNEL" }, actor);
    expect(repository.update).toHaveBeenCalledWith("e1", { condition: "NON_FONCTIONNEL" });
  });

  it("refuse de changer manuellement le statut d'un équipement affecté", async () => {
    const { service } = setup(record({ status: "ASSIGNED" }));
    expect(await codeOf(service.update("e1", { status: "AVAILABLE" }, actor))).toBe("EQUIPMENT_ASSIGNED");
  });

  it("contrôle les dates sur les valeurs finales, même si une seule est modifiée", async () => {
    const { service } = setup(record({ commissionedAt: new Date("2024-06-01") }));
    expect(await codeOf(service.update("e1", { decommissionedAt: new Date("2024-01-01") }, actor))).toBe("VALIDATION_ERROR");
  });

  it("404 sur un équipement inconnu", async () => {
    const { service } = setup(null);
    expect(await codeOf(service.update("x", { name: "Autre" }, actor))).toBe("EQUIPMENT_NOT_FOUND");
  });
});

describe("mise à jour de statut par lot", () => {
  it("détaille le refus d'un identifiant inexistant et met à jour les autres", async () => {
    const { service, repository } = setup(record({ id: "e1" }));
    const result = await service.batchStatus(["e1", "inconnu"], "IN_MAINTENANCE", actor);
    expect(result.updated).toBe(1);
    expect(result.refused).toBe(1);
    expect(result.results).toEqual([
      { id: "e1", ok: true },
      expect.objectContaining({ id: "inconnu", ok: false, code: "EQUIPMENT_NOT_FOUND" }),
    ]);
    expect(repository.setStatus).toHaveBeenCalledWith(["e1"], "IN_MAINTENANCE");
  });

  it("refuse un équipement affecté sans toucher aux autres refus", async () => {
    const { service, repository } = setup(record({ status: "ASSIGNED" }));
    const result = await service.batchStatus(["e1"], "AVAILABLE", actor);
    expect(result.results[0]).toMatchObject({ ok: false, code: "EQUIPMENT_ASSIGNED" });
    expect(repository.setStatus).not.toHaveBeenCalled();
  });

  it("refuse le statut ASSIGNED pour tout le lot", async () => {
    const { service } = setup();
    expect(await codeOf(service.batchStatus(["e1"], "ASSIGNED", actor))).toBe("VALIDATION_ERROR");
  });

  it("dédoublonne les identifiants", async () => {
    const { service } = setup();
    const result = await service.batchStatus(["e1", "e1"], "RETIRED", actor);
    expect(result.results).toHaveLength(1);
  });
});

describe("suppression", () => {
  it("refuse la suppression d'un équipement affecté", async () => {
    const { service, repository } = setup(record(), { active: 1 });
    expect(await codeOf(service.remove("e1", actor))).toBe("EQUIPMENT_HAS_ACTIVE_ASSIGNMENT");
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it("supprime un équipement non affecté, son image et consigne l'audit", async () => {
    const { service, repository, storage, audit } = setup(record({ imageKey: "equipment/a.png" }));
    await service.remove("e1", actor);
    expect(repository.remove).toHaveBeenCalledWith("e1");
    expect(storage.delete).toHaveBeenCalledWith("equipment/a.png");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "EQUIPMENT_DELETED" }));
  });

  it("explique qu'un équipement présent dans l'historique doit être retiré plutôt que supprimé", async () => {
    const { service, repository } = setup();
    repository.remove.mockRejectedValue({ code: "P2003" });
    expect(await codeOf(service.remove("e1", actor))).toBe("EQUIPMENT_HAS_HISTORY");
  });
});

describe("catégories", () => {
  it("refuse « LAPTOP » quand « Laptop » existe (clé insensible à la casse)", async () => {
    const { service, repository } = setup();
    repository.findCategoryByKey.mockResolvedValue({ id: "c-existante" });
    expect(await codeOf(service.createCategory({ name: "LAPTOP" }, actor))).toBe("CATEGORY_ALREADY_EXISTS");
    expect(repository.findCategoryByKey).toHaveBeenCalledWith("laptop");
  });

  it("ignore les espaces de bord pour l'unicité", async () => {
    const { service, repository } = setup();
    await service.createCategory({ name: "  Écrans  " }, actor);
    expect(repository.createCategory).toHaveBeenCalledWith(expect.objectContaining({ name: "Écrans", nameKey: "écrans" }));
  });

  it("renvoie le nombre d'équipements de chaque catégorie en liste", async () => {
    const { service } = setup();
    const { items } = await service.listCategories({ page: 1, limit: 20, sortBy: "name", sortOrder: "asc" });
    expect(items[0]).toMatchObject({ equipmentCount: 3 });
    expect(items[0]).not.toHaveProperty("_count");
  });

  it("refuse la suppression d'une catégorie utilisée avec 409 CATEGORY_IN_USE et le décompte", async () => {
    const { service, repository } = setup(record(), { categoryCount: 4 });
    try {
      await service.deleteCategory(UUID, actor);
      throw new Error("aurait dû échouer");
    } catch (e) {
      const err = e as AppError;
      expect(err.status).toBe(409);
      expect(err.code).toBe("CATEGORY_IN_USE");
      expect(err.details).toEqual({ equipmentCount: 4 });
    }
    expect(repository.deleteCategory).not.toHaveBeenCalled();
  });

  it("404 sur une catégorie inexistante (lecture, modification, suppression)", async () => {
    const { service, repository } = setup();
    repository.findCategory.mockResolvedValue(null);
    expect(await codeOf(service.getCategory("x"))).toBe("CATEGORY_NOT_FOUND");
    expect(await codeOf(service.updateCategory("x", { name: "Autre" }, actor))).toBe("CATEGORY_NOT_FOUND");
    expect(await codeOf(service.deleteCategory("x", actor))).toBe("CATEGORY_NOT_FOUND");
  });

  it("renommer en gardant sa propre clé est permis", async () => {
    const { service, repository } = setup();
    repository.findCategoryByKey.mockResolvedValue({ id: UUID });
    expect(await codeOf(service.updateCategory(UUID, { name: "LAPTOP" }, actor))).toBeNull();
  });
});

describe("fournisseurs", () => {
  it("refuse un nom en doublon", async () => {
    const { service, repository } = setup();
    repository.findSupplierByName.mockResolvedValue({ id: "autre" });
    expect(await codeOf(service.createSupplier({ name: "Dell" }, actor))).toBe("SUPPLIER_ALREADY_EXISTS");
  });

  it("refuse la suppression d'un fournisseur référencé par un équipement (409)", async () => {
    const { service, repository } = setup();
    repository.countEquipmentOfSupplier.mockResolvedValue(2);
    expect(await codeOf(service.deleteSupplier(UUID2, actor))).toBe("SUPPLIER_IN_USE");
    expect(repository.deleteSupplier).not.toHaveBeenCalled();
  });

  it("supprime un fournisseur non utilisé", async () => {
    const { service, repository } = setup();
    await service.deleteSupplier(UUID2, actor);
    expect(repository.deleteSupplier).toHaveBeenCalledWith(UUID2);
  });
});

describe("image", () => {
  it("enregistre l'image, expose son URL et supprime l'ancienne", async () => {
    const { service, storage } = setup(record({ imageKey: "equipment/old.png" }));
    const result = await service.setImage("e1", { buffer: Buffer.from("x"), contentType: "image/png", extension: "png" }, actor);
    expect(storage.save).toHaveBeenCalledWith(expect.objectContaining({ folder: "equipment" }));
    expect(storage.delete).toHaveBeenCalledWith("equipment/old.png");
    expect(result.imageUrl).toBe("http://files/equipment/new.png");
  });
});

describe("contrat consommé par assignments", () => {
  it("transmet la transaction de l'appelant au repository", async () => {
    const { service, repository } = setup();
    const tx = { tx: true };
    await service.statusPort.setStatus(["e1"], "ASSIGNED", tx as never);
    expect(repository.setStatus).toHaveBeenCalledWith(["e1"], "ASSIGNED", tx);
  });
});
