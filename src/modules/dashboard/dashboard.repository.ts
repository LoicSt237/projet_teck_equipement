import type { Db } from "../../db/client";

/**
 * Agrégations SQL exécutées à chaque lecture (D6) : aucune table de compteurs, donc aucune dérive possible.
 * Le tableau de bord est le seul module autorisé à lire plusieurs domaines, uniquement en lecture agrégée.
 */
export function createDashboardRepository(db: Db) {
  return {
    totalEquipments: () => db.equipment.count(),

    equipmentByStatus: () =>
      db.equipment.groupBy({ by: ["status"], _count: { _all: true } }),

    /** Total et disponibles par catégorie, en une seule requête avec jointure. */
    equipmentByCategory: () =>
      db.$queryRaw<{ id: string; name: string; total: number; available: number }[]>`
        SELECT c."id", c."name",
               COUNT(e."id")::int AS "total",
               COUNT(e."id") FILTER (WHERE e."status" = 'AVAILABLE')::int AS "available"
        FROM "Category" c
        JOIN "Equipment" e ON e."categoryId" = c."id"
        GROUP BY c."id", c."name"
        ORDER BY "total" DESC, c."name" ASC`,

    activeAssignmentsByType: () =>
      db.assignment.groupBy({ by: ["assigneeType"], where: { status: "ACTIVE" }, _count: { _all: true } }),

    inventoriesInProgress: () => db.inventory.count({ where: { status: "IN_PROGRESS" } }),
  };
}

export type DashboardRepository = ReturnType<typeof createDashboardRepository>;
