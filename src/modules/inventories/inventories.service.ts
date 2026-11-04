import type { Db } from "../../db/client";
import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { isUniqueViolation } from "../../shared/prisma-errors";
import type { AuditRecorder } from "../audit";
import type { EquipmentService } from "../equipment";
import type { UsersService } from "../users";
import type { InventoriesRepository } from "./inventories.repository";
import type { CheckItemInput, InventoryListQuery } from "./inventories.schemas";

export interface InventoriesDeps {
  db: Db;
  repository: InventoriesRepository;
  equipment: Pick<EquipmentService, "statusPort">;
  users: Pick<UsersService, "displayNames">;
  audit: AuditRecorder;
}

export function createInventoriesService({ db, repository, equipment, users, audit }: InventoriesDeps) {
  const notFound = () => AppError.notFound("INVENTORY_NOT_FOUND", "Campagne d'inventaire introuvable");
  const closed = () => AppError.conflict("INVENTORY_CLOSED", "Cette campagne d'inventaire est clôturée");

  const totalsOf = (counts: { total: number; found: number } | undefined) => {
    const total = counts?.total ?? 0;
    const found = counts?.found ?? 0;
    return { total, found, missing: total - found };
  };

  const mustFind = async (id: string) => {
    const inventory = await repository.findById(id);
    if (!inventory) throw notFound();
    return inventory;
  };

  const service = {
    async create(title: string, actor: AuthUser) {
      const inventory = await repository.create({ title, createdById: actor.id });
      await audit.record({
        action: "INVENTORY_CREATED",
        module: "inventories",
        entity: "Inventory",
        entityId: inventory.id,
        actorId: actor.id,
        metadata: { title },
      });
      return { ...inventory, totals: totalsOf(undefined) };
    },

    async list(q: InventoryListQuery) {
      const { items, total } = await repository.list(q);
      const counts = await repository.counts(items.map((i) => i.id));
      return { items: items.map((i) => ({ ...i, totals: totalsOf(counts.get(i.id)) })), total };
    },

    /** Détail : lignes enrichies (équipement, trouvé ou non, note, date de vérification) et totaux. */
    async get(id: string) {
      const inventory = await mustFind(id);
      const items = await repository.listItems(id);
      const [equipmentRows, creators] = await Promise.all([
        items.length ? equipment.statusPort.findByIds(items.map((i) => i.equipmentId)) : Promise.resolve([]),
        inventory.createdById ? users.displayNames([inventory.createdById]) : Promise.resolve(new Map<string, string>()),
      ]);
      const byId = new Map(equipmentRows.map((e) => [e.id, e]));
      const found = items.filter((i) => i.found).length;
      return {
        ...inventory,
        createdByName: inventory.createdById ? (creators.get(inventory.createdById) ?? null) : null,
        totals: { total: items.length, found, missing: items.length - found },
        items: items.map((i) => ({
          id: i.id,
          equipmentId: i.equipmentId,
          equipmentName: byId.get(i.equipmentId)?.name ?? null,
          serialNumber: byId.get(i.equipmentId)?.serialNumber ?? null,
          found: i.found,
          note: i.note,
          checkedAt: i.checkedAt,
        })),
      };
    },

    /** Ajout atomique : un équipement inexistant ou déjà présent refuse tout le lot. */
    async addItems(id: string, equipmentIds: string[], actor: AuthUser) {
      await mustFind(id);
      const ids = [...new Set(equipmentIds)];
      const known = new Set((await equipment.statusPort.findByIds(ids)).map((e) => e.id));
      const unknown = ids.filter((e) => !known.has(e));
      if (unknown.length) {
        throw new AppError("EQUIPMENT_NOT_FOUND", 404, "Un ou plusieurs équipements n'existent pas", { equipmentIds: unknown });
      }

      let created;
      try {
        created = await db.$transaction(async (tx) => {
          await repository.lockShared(id, tx);
          const inventory = await repository.findById(id, tx);
          if (!inventory) throw notFound();
          if (inventory.status !== "IN_PROGRESS") throw closed();
          const already = await repository.existingEquipmentIds(id, ids, tx);
          if (already.size) {
            throw AppError.conflict("INVENTORY_ITEM_ALREADY_EXISTS", "Un ou plusieurs équipements figurent déjà dans cette campagne", {
              equipmentIds: [...already],
            });
          }
          return repository.addItems(id, ids, tx);
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw AppError.conflict("INVENTORY_ITEM_ALREADY_EXISTS", "Un ou plusieurs équipements figurent déjà dans cette campagne");
        }
        throw error;
      }
      await audit.record({
        action: "INVENTORY_ITEMS_ADDED",
        module: "inventories",
        entity: "Inventory",
        entityId: id,
        actorId: actor.id,
        metadata: { count: created.length },
      });
      return { added: created.length };
    },

    /** Pointage d'une ligne d'une campagne en cours ; enregistre la date de vérification. */
    async checkItem(id: string, itemId: string, input: CheckItemInput) {
      return db.$transaction(async (tx) => {
        await repository.lockShared(id, tx);
        const inventory = await repository.findById(id, tx);
        if (!inventory) throw notFound();
        if (inventory.status !== "IN_PROGRESS") throw closed();
        const item = await repository.findItem(id, itemId);
        if (!item) throw AppError.notFound("INVENTORY_ITEM_NOT_FOUND", "Ligne d'inventaire introuvable");
        return repository.updateItem(itemId, { found: input.found, note: input.note, checkedAt: new Date() }, tx);
      });
    },

    async close(id: string, actor: AuthUser) {
      await mustFind(id);
      if ((await repository.closeIfInProgress(id)) === 0) throw closed();
      await audit.record({
        action: "INVENTORY_CLOSED",
        module: "inventories",
        entity: "Inventory",
        entityId: id,
        actorId: actor.id,
      });
      return service.get(id);
    },
  };

  return service;
}

export type InventoriesService = ReturnType<typeof createInventoriesService>;
