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

    /**
     * Répartition en groupes qui ne se chevauchent pas, évalués dans l'ordre (la somme égale toujours le total) :
     * retiré, à compléter, en maintenance, en panne (non fonctionnel), en stock (disponible), en service (affecté).
     */
    async situation() {
      const [row] = await db.$queryRaw<{ retired: number; toComplete: number; inMaintenance: number; broken: number; inStock: number; inService: number }[]>`
        SELECT
          COUNT(*) FILTER (WHERE "status" = 'RETIRED')::int AS "retired",
          COUNT(*) FILTER (WHERE "status" = 'A_COMPLETER')::int AS "toComplete",
          COUNT(*) FILTER (WHERE "status" = 'IN_MAINTENANCE')::int AS "inMaintenance",
          COUNT(*) FILTER (WHERE "status" IN ('AVAILABLE', 'ASSIGNED') AND "condition" = 'NON_FONCTIONNEL')::int AS "broken",
          COUNT(*) FILTER (WHERE "status" = 'AVAILABLE' AND "condition" = 'FONCTIONNEL')::int AS "inStock",
          COUNT(*) FILTER (WHERE "status" = 'ASSIGNED' AND "condition" = 'FONCTIONNEL')::int AS "inService"
        FROM "Equipment"`;
      return row!;
    },

    /** Valeur d'achat des équipements non retirés ; les équipements sans prix sont comptés à part, jamais comme zéro. */
    async parkValue() {
      const [row] = await db.$queryRaw<{ total: string | null; priced: number; unpriced: number }[]>`
        SELECT COALESCE(SUM("purchasePrice"), 0)::text AS "total",
               COUNT(*) FILTER (WHERE "purchasePrice" IS NOT NULL)::int AS "priced",
               COUNT(*) FILTER (WHERE "purchasePrice" IS NULL)::int AS "unpriced"
        FROM "Equipment"
        WHERE "status" <> 'RETIRED'`;
      return row!;
    },

    /**
     * Les cinq départements qui détiennent le plus d'équipements : affectés au département, à l'un de ses postes ou à l'un de
     * ses utilisateurs. Une affectation active est unique par équipement : chaque équipement n'est compté qu'une fois.
     */
    topDepartments: (limit = 5) =>
      db.$queryRaw<{ id: string; name: string; count: number }[]>`
        WITH held AS (
          SELECT a."equipmentId", a."assigneeId" AS "departmentId"
          FROM "Assignment" a WHERE a."status" = 'ACTIVE' AND a."assigneeType" = 'DEPARTMENT'
          UNION
          SELECT a."equipmentId", p."departmentId"
          FROM "Assignment" a JOIN "Position" p ON p."id" = a."assigneeId"
          WHERE a."status" = 'ACTIVE' AND a."assigneeType" = 'POSITION'
          UNION
          SELECT a."equipmentId", u."departmentId"
          FROM "Assignment" a JOIN "User" u ON u."id" = a."assigneeId"
          WHERE a."status" = 'ACTIVE' AND a."assigneeType" = 'USER' AND u."departmentId" IS NOT NULL
        )
        SELECT d."id", d."name", COUNT(DISTINCT h."equipmentId")::int AS "count"
        FROM held h JOIN "Department" d ON d."id" = h."departmentId"
        GROUP BY d."id", d."name"
        ORDER BY "count" DESC, d."name" ASC
        LIMIT ${limit}`,

    inventoriesInProgress: () => db.inventory.count({ where: { status: "IN_PROGRESS" } }),
  };
}

export type DashboardRepository = ReturnType<typeof createDashboardRepository>;
