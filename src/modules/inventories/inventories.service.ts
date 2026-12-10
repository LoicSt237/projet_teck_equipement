import type { Db } from "../../db/client";
import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { formatInventoryNumber } from "../../shared/inventory-number";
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
  /** Périmètre d'une campagne par service : département, postes, utilisateurs, équipements détenus. */
  scope?: {
    getDepartment: (id: string) => Promise<{ id: string; name: string }>;
    positionIdsOf: (departmentId: string) => Promise<string[]>;
    userIdsOf: (departmentId: string) => Promise<string[]>;
    activeEquipmentIdsOf: (groups: { userIds: string[]; positionIds: string[]; departmentIds: string[] }) => Promise<string[]>;
  };
}

/** Délai par défaut sans vérification pour qu'un équipement affecté soit signalé, et plafond de la liste. */
export const GHOST_MONTHS_DEFAULT = 6;
const GHOST_LIST_LIMIT = 200;

export function createInventoriesService({ db, repository, equipment, users, audit, scope }: InventoriesDeps) {
  const notFound = () => AppError.notFound("INVENTORY_NOT_FOUND", "Campagne d'inventaire introuvable");
  const closed = () => AppError.conflict("INVENTORY_CLOSED", "Cette campagne d'inventaire est clôturée");

  /**
   * Totaux d'une campagne. `found` / `missing` gardent leur sens historique ; le détail distingue vérifiées (au bon endroit),
   * trouvées ailleurs, introuvables et non vérifiées. À la clôture, une ligne jamais pointée compte comme introuvable.
   */
  const totalsOf = (
    counts: { total: number; found: number; otherLocation?: number; explicitMissing?: number } | undefined,
    status: "IN_PROGRESS" | "COMPLETED" = "IN_PROGRESS",
  ) => {
    const total = counts?.total ?? 0;
    const found = counts?.found ?? 0;
    const otherLocation = counts?.otherLocation ?? 0;
    const explicitMissing = counts?.explicitMissing ?? 0;
    const pending = total - found - explicitMissing;
    return {
      total,
      found,
      missing: total - found,
      verified: found - otherLocation,
      otherLocation,
      notFound: status === "COMPLETED" ? explicitMissing + pending : explicitMissing,
      unverified: status === "COMPLETED" ? 0 : pending,
    };
  };

  /** Résultat d'une ligne, dérivé (jamais stocké). */
  const resultOf = (item: { found: boolean; foundLocation: string | null; checkedAt: Date | null }, status: string) => {
    if (item.found) return item.foundLocation ? "OTHER_LOCATION" : "VERIFIED";
    if (item.checkedAt || status === "COMPLETED") return "NOT_FOUND";
    return "UNVERIFIED";
  };

  const mustFind = async (id: string) => {
    const inventory = await repository.findById(id);
    if (!inventory) throw notFound();
    return inventory;
  };

  const service = {
    async create(title: string, actor: AuthUser, departmentId?: string) {
      if (!departmentId) {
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
      }

      // Campagne par service : équipements détenus par le département, ses postes et ses utilisateurs (404 si département inconnu).
      if (!scope) throw new Error("Périmètre de service non configuré");
      const department = await scope.getDepartment(departmentId);
      const [positionIds, userIds] = await Promise.all([scope.positionIdsOf(departmentId), scope.userIdsOf(departmentId)]);
      const equipmentIds = await scope.activeEquipmentIdsOf({ userIds, positionIds, departmentIds: [departmentId] });
      const inventory = await db.$transaction((tx) => repository.createWithItems({ title, createdById: actor.id, departmentId }, equipmentIds, tx));
      await audit.record({
        action: "INVENTORY_CREATED",
        module: "inventories",
        entity: "Inventory",
        entityId: inventory.id,
        actorId: actor.id,
        metadata: { title, departmentId, expected: equipmentIds.length },
      });
      return {
        ...inventory,
        departmentName: department.name,
        totals: totalsOf({ total: equipmentIds.length, found: 0 }),
        ...(equipmentIds.length === 0 ? { message: "Aucun équipement n'est affecté à ce service : la campagne est vide." } : {}),
      };
    },

    async list(q: InventoryListQuery) {
      const { items, total } = await repository.list(q);
      const counts = await repository.counts(items.map((i) => i.id));
      return { items: items.map((i) => ({ ...i, totals: totalsOf(counts.get(i.id), i.status) })), total };
    },

    /** Équipements « fantômes » (introuvables aux deux derniers inventaires, ou non vérifiés depuis `months` mois). */
    async ghosts(months = GHOST_MONTHS_DEFAULT) {
      const rows = await repository.ghosts(months, GHOST_LIST_LIMIT);
      return rows.map((r) => ({
        equipmentId: r.id,
        name: r.name,
        serialNumber: r.serialNumber,
        inventoryNumber: formatInventoryNumber(r.inventorySeq),
        location: r.location,
        reason: r.reason,
        missedInventories: r.missedInventories,
        lastVerifiedAt: r.lastVerifiedAt,
        // Mois écoulés depuis la dernière vérification connue (affectation ou création comprises).
        monthsSinceVerified: Math.max(0, Math.floor((Date.now() - new Date(r.referenceAt).getTime()) / (30.44 * 86_400_000))),
      }));
    },

    /** Nombre de fantômes (compteur du tableau de bord). */
    async ghostCount(months = GHOST_MONTHS_DEFAULT) {
      return (await repository.ghosts(months, GHOST_LIST_LIMIT)).length;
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
      const counts = {
        total: items.length,
        found,
        otherLocation: items.filter((i) => i.found && i.foundLocation).length,
        explicitMissing: items.filter((i) => !i.found && i.checkedAt).length,
      };
      const departmentName = inventory.departmentId ? (await scope?.getDepartment(inventory.departmentId).catch(() => null))?.name ?? null : null;
      return {
        ...inventory,
        createdByName: inventory.createdById ? (creators.get(inventory.createdById) ?? null) : null,
        departmentName,
        totals: totalsOf(counts, inventory.status),
        items: items.map((i) => ({
          id: i.id,
          equipmentId: i.equipmentId,
          equipmentName: byId.get(i.equipmentId)?.name ?? null,
          serialNumber: byId.get(i.equipmentId)?.serialNumber ?? null,
          inventoryNumber: byId.get(i.equipmentId) ? formatInventoryNumber(byId.get(i.equipmentId)!.inventorySeq) : null,
          expectedLocation: byId.get(i.equipmentId)?.location ?? null,
          found: i.found,
          note: i.note,
          checkedAt: i.checkedAt,
          foundLocation: i.foundLocation,
          result: resultOf(i, inventory.status),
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
        // La localisation constatée n'est retenue que si l'équipement est trouvé ET qu'elle diffère de celle enregistrée.
        let foundLocation: string | null = null;
        const seen = input.foundLocation?.trim();
        if (input.found && seen) {
          const [row] = await equipment.statusPort.findByIds([item.equipmentId], tx);
          const expected = row?.location?.trim().toLowerCase();
          if (seen.toLowerCase() !== expected) foundLocation = seen;
        }
        return repository.updateItem(itemId, { found: input.found, note: input.note, checkedAt: new Date(), foundLocation }, tx);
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
