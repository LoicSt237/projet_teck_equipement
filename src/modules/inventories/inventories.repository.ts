import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type { InventoryListQuery } from "./inventories.schemas";

type Client = Db | Prisma.TransactionClient;

export function createInventoriesRepository(db: Db) {
  return {
    create: (data: { title: string; createdById: string; departmentId?: string }) => db.inventory.create({ data }),

    /** Campagne et lignes dans la même transaction (campagne par service). */
    async createWithItems(data: { title: string; createdById: string; departmentId: string }, equipmentIds: string[], client: Client) {
      const inventory = await client.inventory.create({ data });
      if (equipmentIds.length) await this.addItems(inventory.id, equipmentIds, client);
      return inventory;
    },

    async list(q: InventoryListQuery) {
      const where: Prisma.InventoryWhereInput = q.status ? { status: q.status } : {};
      const [items, total] = await Promise.all([
        db.inventory.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...toSkipTake(q) }),
        db.inventory.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string, client: Client = db) => client.inventory.findUnique({ where: { id } }),

    /**
     * Totaux par campagne en UNE requête groupée : lignes, trouvées, trouvées ailleurs (localisation constatée) et
     * explicitement « non trouvées » (pointées sans être trouvées).
     */
    async counts(inventoryIds: string[]) {
      const result = new Map<string, { total: number; found: number; otherLocation: number; explicitMissing: number }>();
      if (!inventoryIds.length) return result;
      const rows = await db.$queryRaw<{ inventoryId: string; total: number; found: number; other: number; explicitMissing: number }[]>`
        SELECT "inventoryId",
               COUNT(*)::int AS "total",
               COUNT(*) FILTER (WHERE "found")::int AS "found",
               COUNT(*) FILTER (WHERE "found" AND "foundLocation" IS NOT NULL)::int AS "other",
               COUNT(*) FILTER (WHERE NOT "found" AND "checkedAt" IS NOT NULL)::int AS "explicitMissing"
        FROM "InventoryItem"
        WHERE "inventoryId" = ANY(${inventoryIds}::uuid[])
        GROUP BY "inventoryId"`;
      for (const r of rows) result.set(r.inventoryId, { total: r.total, found: r.found, otherLocation: r.other, explicitMissing: r.explicitMissing });
      return result;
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

    updateItem: (
      itemId: string,
      data: { found: boolean; note: string | null | undefined; checkedAt: Date; foundLocation: string | null },
      client: Client = db,
    ) =>
      client.inventoryItem.update({
        where: { id: itemId },
        data: { found: data.found, note: data.note ?? null, checkedAt: data.checkedAt, foundLocation: data.foundLocation },
      }),

    /**
     * Équipements « fantômes », calculés à chaque lecture (aucune table dédiée) :
     *  - MISSING_TWICE : introuvables (non trouvés) dans leurs DEUX dernières campagnes clôturées, et pas retrouvés depuis ;
     *  - NOT_VERIFIED : affectés, sans aucune vérification depuis `months` mois (le délai se compte depuis le plus récent de la
     *    dernière vérification trouvée, de l'affectation en cours et de la création : un équipement récent n'est pas signalé).
     * Les équipements retirés sont ignorés. Ordre : introuvables deux fois d'abord, puis les plus anciennement vérifiés.
     */
    async ghosts(months: number, limit: number) {
      return db.$queryRaw<
        { id: string; name: string; serialNumber: string; inventorySeq: number; location: string | null; reason: "MISSING_TWICE" | "NOT_VERIFIED"; lastVerifiedAt: Date | null; referenceAt: Date; missedInventories: number }[]
      >`
        WITH ranked AS (
          SELECT ii."equipmentId", ii."found", inv."endedAt",
                 ROW_NUMBER() OVER (PARTITION BY ii."equipmentId" ORDER BY inv."endedAt" DESC, inv."id" DESC) AS rn
          FROM "InventoryItem" ii
          JOIN "Inventory" inv ON inv."id" = ii."inventoryId"
          WHERE inv."status" = 'COMPLETED'
        ),
        missed AS (
          SELECT "equipmentId", MAX("endedAt") AS "lastEnded"
          FROM ranked
          WHERE rn <= 2
          GROUP BY "equipmentId"
          HAVING COUNT(*) = 2 AND BOOL_AND(NOT "found")
        ),
        seen AS (
          SELECT "equipmentId", MAX("checkedAt") AS "at" FROM "InventoryItem" WHERE "found" GROUP BY "equipmentId"
        ),
        held AS (
          SELECT "equipmentId", "assignedAt" FROM "Assignment" WHERE "status" = 'ACTIVE'
        ),
        candidates AS (
          SELECT e."id", e."name", e."serialNumber", e."inventorySeq", e."location",
                 s."at" AS "lastVerifiedAt",
                 GREATEST(s."at", h."assignedAt", e."createdAt") AS "referenceAt",
                 (m."equipmentId" IS NOT NULL AND (s."at" IS NULL OR s."at" <= m."lastEnded")) AS "missedTwice",
                 (h."equipmentId" IS NOT NULL
                  AND GREATEST(s."at", h."assignedAt", e."createdAt") < now() - make_interval(months => ${months}::int)) AS "stale"
          FROM "Equipment" e
          LEFT JOIN missed m ON m."equipmentId" = e."id"
          LEFT JOIN seen s ON s."equipmentId" = e."id"
          LEFT JOIN held h ON h."equipmentId" = e."id"
          WHERE e."status" <> 'RETIRED'
        )
        SELECT "id", "name", "serialNumber", "inventorySeq", "location", "lastVerifiedAt", "referenceAt",
               CASE WHEN "missedTwice" THEN 'MISSING_TWICE' ELSE 'NOT_VERIFIED' END AS "reason",
               CASE WHEN "missedTwice" THEN 2 ELSE 0 END AS "missedInventories"
        FROM candidates
        WHERE "missedTwice" OR "stale"
        ORDER BY ("missedTwice") DESC, "referenceAt" ASC, "inventorySeq" ASC
        LIMIT ${limit}`;
    },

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
