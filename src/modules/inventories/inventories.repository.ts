import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type { InventoryListQuery } from "./inventories.schemas";

type Client = Db | Prisma.TransactionClient;

export function createInventoriesRepository(db: Db) {
  return {
    create: (data: { title: string; createdById: string }) => db.inventory.create({ data }),

    async list(q: InventoryListQuery) {
      const where: Prisma.InventoryWhereInput = q.status ? { status: q.status } : {};
      const [items, total] = await Promise.all([
        db.inventory.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...toSkipTake(q) }),
        db.inventory.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string, client: Client = db) => client.inventory.findUnique({ where: { id } }),

    /** Total et trouvés par campagne, en deux requêtes groupées (pas une par campagne). */
    async counts(inventoryIds: string[]) {
      if (!inventoryIds.length) return new Map<string, { total: number; found: number }>();
      const [totals, founds] = await Promise.all([
        db.inventoryItem.groupBy({ by: ["inventoryId"], where: { inventoryId: { in: inventoryIds } }, _count: { _all: true } }),
        db.inventoryItem.groupBy({ by: ["inventoryId"], where: { inventoryId: { in: inventoryIds }, found: true }, _count: { _all: true } }),
      ]);
      const foundBy = new Map(founds.map((f) => [f.inventoryId, f._count._all]));
      return new Map(totals.map((t) => [t.inventoryId, { total: t._count._all, found: foundBy.get(t.inventoryId) ?? 0 }]));
    },

    listItems: (inventoryId: string) => db.inventoryItem.findMany({ where: { inventoryId }, orderBy: { id: "asc" } }),
    findItem: (inventoryId: string, itemId: string) => db.inventoryItem.findFirst({ where: { id: itemId, inventoryId } }),

    existingEquipmentIds: async (inventoryId: string, equipmentIds: string[], client: Client = db) =>
      new Set(
        (await client.inventoryItem.findMany({ where: { inventoryId, equipmentId: { in: equipmentIds } }, select: { equipmentId: true } })).map(
          (i) => i.equipmentId,
        ),
      ),

    addItems: (inventoryId: string, equipmentIds: string[], client: Client) =>
      client.inventoryItem.createManyAndReturn({
        data: equipmentIds.map((equipmentId) => ({ inventoryId, equipmentId, found: false })),
      }),

    updateItem: (itemId: string, data: { found: boolean; note: string | null | undefined; checkedAt: Date }, client: Client = db) =>
      client.inventoryItem.update({ where: { id: itemId }, data: { found: data.found, note: data.note ?? null, checkedAt: data.checkedAt } }),

    /**
     * Verrou partagé sur la campagne : une clôture simultanée (UPDATE) attend la fin de l'ajout ou du pointage en
     * cours, donc plus aucun ajout ne peut s'intercaler après la clôture.
     */
    async lockShared(inventoryId: string, client: Client) {
      await client.$queryRaw`SELECT id FROM "Inventory" WHERE id = ${inventoryId}::uuid FOR SHARE`;
    },

    /** Clôture seulement si la campagne est encore en cours ; renvoie le nombre de lignes modifiées (0 ou 1). */
    async closeIfInProgress(id: string) {
      const result = await db.inventory.updateMany({
        where: { id, status: "IN_PROGRESS" },
        data: { status: "COMPLETED", endedAt: new Date() },
      });
      return result.count;
    },
  };
}

export type InventoriesRepository = ReturnType<typeof createInventoriesRepository>;
