import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { parseInventoryNumber } from "../../shared/inventory-number";
import { toSkipTake } from "../../shared/pagination";
import type {
  CategoryListQuery,
  EquipmentListQuery,
  EquipmentStatus,
  SupplierListQuery,
} from "./equipment.schemas";

/** Client Prisma ou transaction : permet à `assignments` de modifier un statut dans SA transaction. */
export type DbOrTx = Db | Prisma.TransactionClient;

export const equipmentInclude = {
  category: { select: { id: true, name: true } },
  supplier: { select: { id: true, name: true } },
} satisfies Prisma.EquipmentInclude;

export type EquipmentRecord = Prisma.EquipmentGetPayload<{ include: typeof equipmentInclude }>;

/** Filtre commun à la liste paginée et à l'export (le fichier exporté respecte les filtres appliqués). */
export function equipmentWhere(
  q: Pick<EquipmentListQuery, "status" | "categoryId" | "supplierId" | "search"> & Partial<Pick<EquipmentListQuery, "createdFrom" | "createdTo">>,
): Prisma.EquipmentWhereInput {
  return {
    // Période d'ajout : du début de createdFrom (00:00 UTC) à la fin de createdTo (23:59:59.999 UTC), bornes incluses.
    ...(q.createdFrom || q.createdTo
      ? {
          createdAt: {
            ...(q.createdFrom ? { gte: new Date(`${q.createdFrom}T00:00:00.000Z`) } : {}),
            ...(q.createdTo ? { lte: new Date(`${q.createdTo}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.supplierId ? { supplierId: q.supplierId } : {}),
    ...(q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: "insensitive" } },
            { serialNumber: { contains: q.search, mode: "insensitive" } },
            // Recherche par numéro d'inventaire : « INV-0042 », « 42 » ou « 0042 ».
            ...(parseInventoryNumber(q.search) !== null ? [{ inventorySeq: parseInventoryNumber(q.search)! }] : []),
          ],
        }
      : {}),
  };
}

export function createEquipmentRepository(db: Db) {
  return {
    // ----------------------------------------------------------------- Équipements
    async list(q: EquipmentListQuery) {
      const where = equipmentWhere(q);
      const [items, total] = await Promise.all([
        db.equipment.findMany({ where, include: equipmentInclude, orderBy: { [q.sortBy]: q.sortOrder }, ...toSkipTake(q) }),
        db.equipment.count({ where }),
      ]);
      return { items, total };
    },

    listAll: (q: Pick<EquipmentListQuery, "status" | "categoryId" | "supplierId" | "search"> & Partial<Pick<EquipmentListQuery, "createdFrom" | "createdTo">>, max: number) =>
      db.equipment.findMany({ where: equipmentWhere(q), include: equipmentInclude, orderBy: { createdAt: "asc" }, take: max }),
    existingSerials: async (serials: string[]) =>
      new Set((await db.equipment.findMany({ where: { serialNumber: { in: serials } }, select: { serialNumber: true } })).map((e) => e.serialNumber)),
    createManyReturning: (rows: Prisma.EquipmentCreateManyInput[], client: DbOrTx) =>
      client.equipment.createManyAndReturn({ data: rows, select: { id: true, serialNumber: true } }),
    ensureCategory: async (name: string, nameKey: string, client: DbOrTx) =>
      (await client.category.findUnique({ where: { nameKey } })) ?? (await client.category.create({ data: { name, nameKey } })),
    ensureSupplier: async (name: string, client: DbOrTx) =>
      (await client.supplier.findUnique({ where: { name } })) ?? (await client.supplier.create({ data: { name } })),
    findById: (id: string, client: DbOrTx = db) => client.equipment.findUnique({ where: { id }, include: equipmentInclude }),
    findManyByIds: (ids: string[], client: DbOrTx = db) =>
      client.equipment.findMany({ where: { id: { in: ids } }, include: equipmentInclude }),
    findByInventorySeq: (inventorySeq: number) => db.equipment.findUnique({ where: { inventorySeq }, include: equipmentInclude }),
    findBySerial: (serialNumber: string) => db.equipment.findUnique({ where: { serialNumber } }),

    create: (data: Prisma.EquipmentUncheckedCreateInput) => db.equipment.create({ data, include: equipmentInclude }),
    update: (id: string, data: Prisma.EquipmentUncheckedUpdateInput) =>
      db.equipment.update({ where: { id }, data, include: equipmentInclude }),
    remove: async (id: string) => {
      await db.equipment.delete({ where: { id } });
    },

    /** Passe plusieurs équipements au statut donné (dans la transaction fournie, le cas échéant). */
    async setStatus(ids: string[], status: EquipmentStatus, client: DbOrTx = db) {
      await client.equipment.updateMany({ where: { id: { in: ids } }, data: { status } });
    },

    /**
     * Réservation atomique : passe à ASSIGNED uniquement les équipements encore AVAILABLE et renvoie leur nombre.
     * Deux affectations simultanées du même équipement ne peuvent donc pas réussir toutes les deux.
     */
    async claimAvailable(ids: string[], client: DbOrTx = db) {
      const result = await client.equipment.updateMany({
        where: { id: { in: ids }, status: "AVAILABLE" },
        data: { status: "ASSIGNED" },
      });
      return result.count;
    },

    // ----------------------------------------------------------------- Catégories
    async listCategories(q: CategoryListQuery) {
      const where: Prisma.CategoryWhereInput = q.search ? { name: { contains: q.search, mode: "insensitive" } } : {};
      const [items, total] = await Promise.all([
        db.category.findMany({
          where,
          orderBy: { [q.sortBy]: q.sortOrder },
          ...toSkipTake(q),
          include: { _count: { select: { equipments: true } } },
        }),
        db.category.count({ where }),
      ]);
      return { items, total };
    },
    categoriesByKeys: (nameKeys: string[]) => db.category.findMany({ where: { nameKey: { in: nameKeys } }, select: { nameKey: true } }),
    createCategories: (rows: { name: string; nameKey: string; description: string | null }[], client: DbOrTx) =>
      client.category.createMany({ data: rows }),
    findCategory: (id: string) =>
      db.category.findUnique({ where: { id }, include: { _count: { select: { equipments: true } } } }),
    findCategoryByKey: (nameKey: string) => db.category.findUnique({ where: { nameKey } }),
    createCategory: (data: { name: string; nameKey: string; description?: string | null }) => db.category.create({ data }),
    updateCategory: (id: string, data: { name?: string; nameKey?: string; description?: string | null }) =>
      db.category.update({ where: { id }, data }),
    deleteCategory: async (id: string) => {
      await db.category.delete({ where: { id } });
    },

    // ----------------------------------------------------------------- Fournisseurs
    async listSuppliers(q: SupplierListQuery) {
      const where: Prisma.SupplierWhereInput = q.search ? { name: { contains: q.search, mode: "insensitive" } } : {};
      const [items, total] = await Promise.all([
        db.supplier.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...toSkipTake(q) }),
        db.supplier.count({ where }),
      ]);
      return { items, total };
    },
    findSupplier: (id: string) => db.supplier.findUnique({ where: { id } }),
    findSupplierByName: (name: string) => db.supplier.findUnique({ where: { name } }),
    countEquipmentOfSupplier: (supplierId: string) => db.equipment.count({ where: { supplierId } }),
    createSupplier: (data: Prisma.SupplierCreateInput) => db.supplier.create({ data }),
    updateSupplier: (id: string, data: Prisma.SupplierUpdateInput) => db.supplier.update({ where: { id }, data }),
    deleteSupplier: async (id: string) => {
      await db.supplier.delete({ where: { id } });
    },
  };
}

export type EquipmentRepository = ReturnType<typeof createEquipmentRepository>;
