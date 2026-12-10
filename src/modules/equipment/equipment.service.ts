import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { isUniqueViolation } from "../../shared/prisma-errors";
import type { ActiveAssignmentChecker } from "../../shared/ports";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { DetectedImage } from "../../shared/storage/image-signature";
import type { AuditRecorder } from "../audit";
import { formatInventoryNumber, parseInventoryNumber } from "../../shared/inventory-number";
import type { DbOrTx, EquipmentRecord, EquipmentRepository } from "./equipment.repository";
import type {
  CategoryCreate,
  CategoryListQuery,
  CategoryUpdate,
  EquipmentCreate,
  EquipmentListQuery,
  EquipmentStatus,
  EquipmentUpdate,
  SupplierCreate,
  SupplierListQuery,
  SupplierUpdate,
} from "./equipment.schemas";

export interface EquipmentDeps {
  repository: EquipmentRepository;
  audit: AuditRecorder;
  activeAssignments: ActiveAssignmentChecker;
  storage: FileStorage;
}

/** Clé de comparaison d'un nom de catégorie : sans espaces de bord et sans tenir compte de la casse. */
export const categoryKey = (name: string) => name.trim().toLowerCase();

export function createEquipmentService({ repository, audit, activeAssignments, storage }: EquipmentDeps) {
  const equipmentNotFound = () => AppError.notFound("EQUIPMENT_NOT_FOUND", "Équipement introuvable");
  const categoryNotFound = () => AppError.notFound("CATEGORY_NOT_FOUND", "Catégorie introuvable");
  const supplierNotFound = () => AppError.notFound("SUPPLIER_NOT_FOUND", "Fournisseur introuvable");
  const serialTaken = () => AppError.conflict("SERIAL_NUMBER_ALREADY_EXISTS", "Ce numéro de série existe déjà");
  const categoryTaken = () => AppError.conflict("CATEGORY_ALREADY_EXISTS", "Une catégorie porte déjà ce nom");
  const supplierTaken = () => AppError.conflict("SUPPLIER_ALREADY_EXISTS", "Un fournisseur porte déjà ce nom");
  const assignedStatusReserved = () =>
    AppError.badRequest("Le statut ASSIGNED est géré uniquement par les affectations", [
      { field: "status", message: "Réservé au module d'affectation" },
    ]);

  /** Forme publique : prix en nombre, image exposée par son URL, numéro d'inventaire formaté (la séquence reste interne). */
  const toPublic = ({ imageKey, purchasePrice, inventorySeq, ...equipment }: EquipmentRecord) => ({
    ...equipment,
    inventoryNumber: formatInventoryNumber(inventorySeq),
    purchasePrice: purchasePrice === null ? null : Number(purchasePrice),
    imageUrl: imageKey ? storage.url(imageKey) : null,
  });

  const mustFind = async (id: string) => {
    const equipment = await repository.findById(id);
    if (!equipment) throw equipmentNotFound();
    return equipment;
  };

  async function assertReferences(categoryId?: string, supplierId?: string | null) {
    if (categoryId && !(await repository.findCategory(categoryId))) throw categoryNotFound();
    if (supplierId && !(await repository.findSupplier(supplierId))) throw supplierNotFound();
  }

  const service = {
    toPublic,

    // ================================================================= Équipements
    async list(q: EquipmentListQuery) {
      const { items, total } = await repository.list(q);
      return { items: items.map(toPublic), total };
    },

    async get(id: string) {
      return toPublic(await mustFind(id));
    },

    /** Retrouve un équipement par son numéro d'inventaire (« INV-0042 », « 42 »…) ; toute forme invalide ou inconnue donne le même 404. */
    async getByInventoryNumber(raw: string) {
      const seq = parseInventoryNumber(raw);
      const found = seq === null ? null : await repository.findByInventorySeq(seq);
      if (!found) throw equipmentNotFound();
      return toPublic(found);
    },

    /** Recherche en lot : renvoie les équipements trouvés parmi les identifiants fournis. */
    async lookup(ids: string[]) {
      return (await repository.findManyByIds([...new Set(ids)])).map(toPublic);
    },

    async create(input: EquipmentCreate, actor: AuthUser) {
      if (input.status === "ASSIGNED") throw assignedStatusReserved();
      await assertReferences(input.categoryId, input.supplierId);
      if (await repository.findBySerial(input.serialNumber)) throw serialTaken();
      try {
        const created = await repository.create({ ...input, status: input.status ?? "AVAILABLE", condition: input.condition ?? "FONCTIONNEL" });
        await audit.record({
          action: "EQUIPMENT_CREATED",
          module: "equipment",
          entity: "Equipment",
          entityId: created.id,
          actorId: actor.id,
          metadata: { serialNumber: created.serialNumber, name: created.name },
        });
        return toPublic(created);
      } catch (error) {
        if (isUniqueViolation(error)) throw serialTaken();
        throw error;
      }
    },

    async update(id: string, input: EquipmentUpdate, actor: AuthUser) {
      const current = await mustFind(id);
      if (input.status === "ASSIGNED" && current.status !== "ASSIGNED") throw assignedStatusReserved();
      if (current.status === "ASSIGNED" && input.status && input.status !== "ASSIGNED") {
        throw AppError.conflict(
          "EQUIPMENT_ASSIGNED",
          "Le statut d'un équipement affecté ne change que par un retour ou un transfert",
        );
      }
      // Cohérence des dates sur les valeurs finales (la requête peut n'en modifier qu'une).
      const commissionedAt = input.commissionedAt !== undefined ? input.commissionedAt : current.commissionedAt;
      const decommissionedAt = input.decommissionedAt !== undefined ? input.decommissionedAt : current.decommissionedAt;
      if (commissionedAt && decommissionedAt && decommissionedAt < commissionedAt) {
        throw AppError.badRequest("La mise hors service ne peut pas précéder la mise en service", [
          { field: "decommissionedAt", message: "Antérieure à la mise en service" },
        ]);
      }
      await assertReferences(input.categoryId, input.supplierId);
      if (input.serialNumber && input.serialNumber !== current.serialNumber) {
        const same = await repository.findBySerial(input.serialNumber);
        if (same && same.id !== id) throw serialTaken();
      }
      try {
        const updated = await repository.update(id, input);
        await audit.record({
          action: "EQUIPMENT_UPDATED",
          module: "equipment",
          entity: "Equipment",
          entityId: id,
          actorId: actor.id,
          metadata: { fields: Object.keys(input) },
        });
        return toPublic(updated);
      } catch (error) {
        if (isUniqueViolation(error)) throw serialTaken();
        throw error;
      }
    },

    async remove(id: string, actor: AuthUser) {
      const current = await mustFind(id);
      const active = await activeAssignments.countActiveForEquipment(id);
      if (active > 0) {
        throw AppError.conflict("EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", "Cet équipement est actuellement affecté", {
          activeAssignments: active,
        });
      }
      try {
        await repository.remove(id);
      } catch (error) {
        if ((error as { code?: string }).code === "P2003") {
          throw AppError.conflict(
            "EQUIPMENT_HAS_HISTORY",
            "Cet équipement figure dans des affectations ou des inventaires : passez-le plutôt au statut RETIRED",
          );
        }
        throw error;
      }
      if (current.imageKey) await storage.delete(current.imageKey).catch(() => undefined);
      await audit.record({
        action: "EQUIPMENT_DELETED",
        module: "equipment",
        entity: "Equipment",
        entityId: id,
        actorId: actor.id,
        metadata: { serialNumber: current.serialNumber },
      });
    },

    /**
     * Mise à jour de statut par lot. Chaque équipement est traité à part : un refus (inconnu, déjà affecté)
     * n'empêche pas les autres, et la réponse détaille le sort de chacun.
     */
    async batchStatus(ids: string[], status: EquipmentStatus, actor: AuthUser) {
      if (status === "ASSIGNED") throw assignedStatusReserved();
      const unique = [...new Set(ids)];
      const found = new Map((await repository.findManyByIds(unique)).map((e) => [e.id, e]));
      const eligible: string[] = [];
      const results = unique.map((id) => {
        const equipment = found.get(id);
        if (!equipment) return { id, ok: false as const, code: "EQUIPMENT_NOT_FOUND", message: "Équipement introuvable" };
        if (equipment.status === "ASSIGNED") {
          return { id, ok: false as const, code: "EQUIPMENT_ASSIGNED", message: "Équipement affecté : retournez-le d'abord" };
        }
        eligible.push(id);
        return { id, ok: true as const };
      });
      if (eligible.length) {
        await repository.setStatus(eligible, status);
        await audit.record({
          action: "EQUIPMENT_STATUS_BULK_UPDATED",
          module: "equipment",
          entity: "Equipment",
          actorId: actor.id,
          metadata: { status, equipmentIds: eligible },
        });
      }
      return { status, updated: eligible.length, refused: unique.length - eligible.length, results };
    },

    async setImage(id: string, image: DetectedImage & { buffer: Buffer }, actor: AuthUser) {
      const current = await mustFind(id);
      const key = await storage.save({
        folder: "equipment",
        buffer: image.buffer,
        contentType: image.contentType,
        extension: image.extension,
      });
      let updated;
      try {
        updated = await repository.update(id, { imageKey: key });
      } catch (error) {
        await storage.delete(key).catch(() => undefined);
        throw error;
      }
      if (current.imageKey) await storage.delete(current.imageKey).catch(() => undefined);
      await audit.record({
        action: "EQUIPMENT_IMAGE_UPDATED",
        module: "equipment",
        entity: "Equipment",
        entityId: id,
        actorId: actor.id,
      });
      return toPublic(updated);
    },

    /**
     * Contrat consommé par `assignments` (D7) : lecture et changement de statut DANS la transaction de l'appelant,
     * sans que `assignments` touche aux tables d'équipement.
     */
    statusPort: {
      findByIds: (ids: string[], tx?: DbOrTx) => repository.findManyByIds(ids, tx),
      setStatus: (ids: string[], status: EquipmentStatus, tx?: DbOrTx) => repository.setStatus(ids, status, tx),
      claimAvailable: (ids: string[], tx?: DbOrTx) => repository.claimAvailable(ids, tx),
    },

    /** Équipements filtrés comme la liste, sans pagination (export), plafonnés pour borner la mémoire. */
    async listForExport(q: Pick<EquipmentListQuery, "status" | "categoryId" | "supplierId" | "search"> & Partial<Pick<EquipmentListQuery, "createdFrom" | "createdTo">>, max = 10_000) {
      return (await repository.listAll(q, max)).map(toPublic);
    },

    /**
     * Contrat consommé par `import-export` : tout s'exécute dans la transaction de l'appelant pour que l'import
     * soit « tout ou rien » sans que ce module touche aux tables d'équipement.
     */
    importPort: {
      existingSerials: (serials: string[]) => repository.existingSerials(serials),
      async existingCategoryKeys(keys: string[]) {
        return new Set((await repository.categoriesByKeys(keys)).map((c) => c.nameKey));
      },
      async createCategories(rows: { name: string; nameKey: string; description: string | null }[], tx: DbOrTx) {
        return (await repository.createCategories(rows, tx)).count;
      },
      async ensureCategory(name: string, tx: DbOrTx) {
        return (await repository.ensureCategory(name.trim(), categoryKey(name), tx)).id;
      },
      async ensureSupplier(name: string, tx: DbOrTx) {
        return (await repository.ensureSupplier(name.trim(), tx)).id;
      },
      /** Crée les équipements et renvoie leur identifiant par numéro de série. */
      async createMany(rows: Parameters<typeof repository.createManyReturning>[0], tx: DbOrTx) {
        const created = await repository.createManyReturning(rows, tx);
        return new Map(created.map((e) => [e.serialNumber, e.id]));
      },
    },

    // ================================================================= Catégories
    async listCategories(q: CategoryListQuery) {
      const { items, total } = await repository.listCategories(q);
      return { items: items.map(({ _count, ...c }) => ({ ...c, equipmentCount: _count.equipments })), total };
    },

    async getCategory(id: string) {
      const category = await repository.findCategory(id);
      if (!category) throw categoryNotFound();
      const { _count, ...rest } = category;
      return { ...rest, equipmentCount: _count.equipments };
    },

    async createCategory(input: CategoryCreate, actor: AuthUser) {
      const name = input.name.trim();
      if (await repository.findCategoryByKey(categoryKey(name))) throw categoryTaken();
      try {
        const created = await repository.createCategory({ name, nameKey: categoryKey(name), description: input.description });
        await audit.record({ action: "CATEGORY_CREATED", module: "equipment", entity: "Category", entityId: created.id, actorId: actor.id });
        return created;
      } catch (error) {
        if (isUniqueViolation(error)) throw categoryTaken();
        throw error;
      }
    },

    async updateCategory(id: string, input: CategoryUpdate, actor: AuthUser) {
      await service.getCategory(id);
      const data: { name?: string; nameKey?: string; description?: string | null } = {};
      if (input.description !== undefined) data.description = input.description;
      if (input.name !== undefined) {
        const key = categoryKey(input.name);
        const same = await repository.findCategoryByKey(key);
        if (same && same.id !== id) throw categoryTaken();
        data.name = input.name.trim();
        data.nameKey = key;
      }
      try {
        const updated = await repository.updateCategory(id, data);
        await audit.record({
          action: "CATEGORY_UPDATED",
          module: "equipment",
          entity: "Category",
          entityId: id,
          actorId: actor.id,
          metadata: { fields: Object.keys(input) },
        });
        return updated;
      } catch (error) {
        if (isUniqueViolation(error)) throw categoryTaken();
        throw error;
      }
    },

    async deleteCategory(id: string, actor: AuthUser) {
      const category = await service.getCategory(id);
      if (category.equipmentCount > 0) {
        throw AppError.conflict(
          "CATEGORY_IN_USE",
          `Cette catégorie contient ${category.equipmentCount} équipement(s)`,
          { equipmentCount: category.equipmentCount },
        );
      }
      await repository.deleteCategory(id);
      await audit.record({ action: "CATEGORY_DELETED", module: "equipment", entity: "Category", entityId: id, actorId: actor.id });
    },

    // ================================================================= Fournisseurs
    listSuppliers: (q: SupplierListQuery) => repository.listSuppliers(q),

    async getSupplier(id: string) {
      const supplier = await repository.findSupplier(id);
      if (!supplier) throw supplierNotFound();
      return supplier;
    },

    async createSupplier(input: SupplierCreate, actor: AuthUser) {
      const name = input.name.trim();
      if (await repository.findSupplierByName(name)) throw supplierTaken();
      try {
        const created = await repository.createSupplier({ ...input, name });
        await audit.record({ action: "SUPPLIER_CREATED", module: "equipment", entity: "Supplier", entityId: created.id, actorId: actor.id });
        return created;
      } catch (error) {
        if (isUniqueViolation(error)) throw supplierTaken();
        throw error;
      }
    },

    async updateSupplier(id: string, input: SupplierUpdate, actor: AuthUser) {
      await service.getSupplier(id);
      if (input.name) {
        const same = await repository.findSupplierByName(input.name.trim());
        if (same && same.id !== id) throw supplierTaken();
      }
      try {
        const updated = await repository.updateSupplier(id, input);
        await audit.record({ action: "SUPPLIER_UPDATED", module: "equipment", entity: "Supplier", entityId: id, actorId: actor.id });
        return updated;
      } catch (error) {
        if (isUniqueViolation(error)) throw supplierTaken();
        throw error;
      }
    },

    async deleteSupplier(id: string, actor: AuthUser) {
      await service.getSupplier(id);
      const used = await repository.countEquipmentOfSupplier(id);
      if (used > 0) {
        throw AppError.conflict("SUPPLIER_IN_USE", `Ce fournisseur est référencé par ${used} équipement(s)`, { equipmentCount: used });
      }
      await repository.deleteSupplier(id);
      await audit.record({ action: "SUPPLIER_DELETED", module: "equipment", entity: "Supplier", entityId: id, actorId: actor.id });
    },
  };

  return service;
}

export type EquipmentService = ReturnType<typeof createEquipmentService>;
