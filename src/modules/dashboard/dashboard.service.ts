import type { DashboardRepository } from "./dashboard.repository";

export const STATUS_LABELS = {
  AVAILABLE: "Disponible",
  ASSIGNED: "Affecté",
  IN_MAINTENANCE: "En maintenance",
  RETIRED: "Retiré",
  A_COMPLETER: "À compléter",
} as const;

export const ASSIGNEE_TYPE_LABELS = {
  USER: "Utilisateurs",
  DEPARTMENT: "Départements",
  POSITION: "Postes",
} as const;

/** Forme de réponse alignée sur l'ancien tableau de bord (le frontend la reprend), sans compteur stocké. */
export function createDashboardService(repository: DashboardRepository) {
  return {
    async getKpis(extra: { ghostEquipments?: number } = {}) {
      const [total, byStatus, byCategory, byType, inProgress, situation, value, top] = await Promise.all([
        repository.totalEquipments(),
        repository.equipmentByStatus(),
        repository.equipmentByCategory(),
        repository.activeAssignmentsByType(),
        repository.inventoriesInProgress(),
        repository.situation(),
        repository.parkValue(),
        repository.topDepartments(),
      ]);

      const statusCounts = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
      const typeCounts = Object.fromEntries(byType.map((t) => [t.assigneeType, t._count._all]));
      const activeAssignments = byType.reduce((sum, t) => sum + t._count._all, 0);

      return {
        equipments: {
          total,
          // Base vide : répartitions vides, sans erreur.
          byStatus: statusCounts,
          byCategory: byCategory.map((c) => ({ categoryId: c.id, name: c.name, total: c.total, available: c.available })),
        },
        assignments: {
          active: activeAssignments,
          byAssigneeType: {
            USER: typeCounts.USER ?? 0,
            DEPARTMENT: typeCounts.DEPARTMENT ?? 0,
            POSITION: typeCounts.POSITION ?? 0,
          },
        },
        inventories: { inProgress, ...(extra.ghostEquipments === undefined ? {} : { ghostEquipments: extra.ghostEquipments }) },
        // Vue d'ensemble : groupes disjoints dont la somme égale le total, valeur d'achat du parc (sans amortissement), top des services.
        overview: {
          situation,
          parkValue: { total: Number(value.total ?? 0), pricedCount: value.priced, unpricedCount: value.unpriced, currency: "FCFA" },
          topDepartments: top.map((d) => ({ departmentId: d.id, name: d.name, count: d.count })),
        },
        labels: { status: STATUS_LABELS, assigneeType: ASSIGNEE_TYPE_LABELS },
        // Calculé à chaque lecture : la donnée est toujours à jour.
        updatedAt: new Date().toISOString(),
      };
    },
  };
}

export type DashboardService = ReturnType<typeof createDashboardService>;
