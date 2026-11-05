import { ASSIGNEE_TYPE_LABELS, STATUS_LABELS } from "../labels";
import type { ApiEquipmentStatus, AssigneeType, Assignment, Category, DashboardKpis, Equipment, InventoryDetail, MockDb } from "../types";
import { buildAssignments } from "./assignments";
import { buildAuditLogs } from "./audit";
import { buildCategories, buildEquipments, buildSuppliers } from "./equipment";
import { ago } from "./helpers";
import { buildInventoryDetails, toInventoryList } from "./inventories";
import { buildDepartments, buildPositions } from "./organization";
import { buildUsers, userCountByDepartmentN } from "./users";

/**
 * Tableau de bord calculé À PARTIR des jeux de données, comme le fait l'API (agrégation à chaque lecture) :
 * les totaux affichés sont toujours cohérents avec les listes.
 */
export function computeDashboard(
  equipments: Equipment[],
  categories: Category[],
  assignments: Assignment[],
  inventories: InventoryDetail[],
): DashboardKpis {
  const byStatus: Partial<Record<ApiEquipmentStatus, number>> = {};
  for (const e of equipments) byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;

  const active = assignments.filter((a) => a.status === "ACTIVE");
  const byAssigneeType: Record<AssigneeType, number> = { USER: 0, DEPARTMENT: 0, POSITION: 0 };
  for (const a of active) byAssigneeType[a.assigneeType] += 1;

  return {
    equipments: {
      total: equipments.length,
      byStatus,
      byCategory: categories
        .map((c) => ({
          categoryId: c.id,
          name: c.name,
          total: equipments.filter((e) => e.categoryId === c.id).length,
          available: equipments.filter((e) => e.categoryId === c.id && e.status === "AVAILABLE").length,
        }))
        .filter((c) => c.total > 0)
        .sort((x, y) => y.total - x.total),
    },
    assignments: { active: active.length, byAssigneeType },
    inventories: { inProgress: inventories.filter((i) => i.status === "IN_PROGRESS").length },
    labels: { status: STATUS_LABELS, assigneeType: ASSIGNEE_TYPE_LABELS },
    updatedAt: ago(0),
  };
}

export function buildMockDb(): MockDb {
  const users = buildUsers();
  const departments = buildDepartments(userCountByDepartmentN());
  const positions = buildPositions();
  const categories = buildCategories();
  const suppliers = buildSuppliers();
  const equipments = buildEquipments();
  const assignments = buildAssignments({ equipments, users });
  const inventoryDetails = buildInventoryDetails(equipments, users);
  const auditLogs = buildAuditLogs(users);
  return {
    users,
    departments,
    positions,
    categories,
    suppliers,
    equipments,
    assignments,
    inventories: toInventoryList(inventoryDetails),
    inventoryDetails,
    auditLogs,
    dashboard: computeDashboard(equipments, categories, assignments, inventoryDetails),
  };
}

/** Base « vide » : premier lancement, aucune donnée. Le tableau de bord se réduit à des zéros, sans erreur. */
export function buildEmptyDb(): MockDb {
  return {
    users: [],
    departments: [],
    positions: [],
    categories: [],
    suppliers: [],
    equipments: [],
    assignments: [],
    inventories: [],
    inventoryDetails: [],
    auditLogs: [],
    dashboard: computeDashboard([], [], [], []),
  };
}

/** Données fictives par défaut (construites une seule fois, déterministes). */
export const mockDb: MockDb = buildMockDb();
export const emptyDb: MockDb = buildEmptyDb();

export { paginate } from "./helpers";
