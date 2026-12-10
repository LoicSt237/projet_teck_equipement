import { ASSIGNEE_TYPE_LABELS, STATUS_LABELS } from "../labels";
import type { ApiEquipmentStatus, AssigneeType, Assignment, Category, DashboardKpis, Department, Equipment, InventoryDetail, MockDb, Position, User } from "../types";
import { buildAssignments } from "./assignments";
import { buildAuditLogs } from "./audit";
import { buildCategories, buildEquipments, buildSuppliers } from "./equipment";
import { computeGhosts } from "../ghosts";
import { ago, NOW } from "./helpers";
import { buildInventoryDetails, toInventoryList } from "./inventories";
import { buildDepartments, buildPositions } from "./organization";
import { buildUsers, userCountByDepartmentN } from "./users";

/**
 * Tableau de bord calculé À PARTIR des jeux de données, comme le fait l'API (agrégation à chaque lecture) :
 * les totaux affichés sont toujours cohérents avec les listes.
 */
/** Vue d'ensemble comme l'API : mêmes groupes disjoints, même valeur d'achat (hors retirés), même classement des services. */
function computeOverview(
  equipments: Equipment[],
  assignments: Assignment[],
  users: Pick<User, "id" | "departmentId">[],
  positions: Pick<Position, "id" | "departmentId">[],
  departments: Pick<Department, "id" | "name">[],
): DashboardKpis["overview"] {
  const situation = { inService: 0, inStock: 0, inMaintenance: 0, broken: 0, retired: 0, toComplete: 0 };
  for (const e of equipments) {
    if (e.status === "RETIRED") situation.retired += 1;
    else if (e.status === "A_COMPLETER") situation.toComplete += 1;
    else if (e.status === "IN_MAINTENANCE") situation.inMaintenance += 1;
    else if (e.condition === "NON_FONCTIONNEL") situation.broken += 1;
    else if (e.status === "AVAILABLE") situation.inStock += 1;
    else situation.inService += 1;
  }
  const kept = equipments.filter((e) => e.status !== "RETIRED");
  const priced = kept.filter((e) => e.purchasePrice !== null);

  const userDept = new Map(users.map((u) => [u.id, u.departmentId]));
  const positionDept = new Map(positions.map((p) => [p.id, p.departmentId]));
  const held = new Map<string, Set<string>>();
  for (const a of assignments) {
    if (a.status !== "ACTIVE") continue;
    const dept = a.assigneeType === "DEPARTMENT" ? a.assigneeId : a.assigneeType === "POSITION" ? positionDept.get(a.assigneeId) : userDept.get(a.assigneeId);
    if (!dept) continue;
    held.set(dept, (held.get(dept) ?? new Set()).add(a.equipmentId));
  }
  const names = new Map(departments.map((d) => [d.id, d.name]));
  const topDepartments = [...held.entries()]
    .filter(([id]) => names.has(id))
    .map(([id, set]) => ({ departmentId: id, name: names.get(id)!, count: set.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr"))
    .slice(0, 5);
  return {
    situation,
    parkValue: { total: priced.reduce((sum, e) => sum + (e.purchasePrice ?? 0), 0), pricedCount: priced.length, unpricedCount: kept.length - priced.length, currency: "FCFA" },
    topDepartments,
  };
}

export function computeDashboard(
  equipments: Equipment[],
  categories: Category[],
  assignments: Assignment[],
  inventories: InventoryDetail[],
  organization: { users: Pick<User, "id" | "departmentId">[]; positions: Pick<Position, "id" | "departmentId">[]; departments: Pick<Department, "id" | "name">[] } = { users: [], positions: [], departments: [] },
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
    inventories: {
      inProgress: inventories.filter((i) => i.status === "IN_PROGRESS").length,
      ghostEquipments: computeGhosts(equipments, assignments, inventories, NOW).length,
    },
    overview: computeOverview(equipments, assignments, organization.users, organization.positions, organization.departments),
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
    dashboard: computeDashboard(equipments, categories, assignments, inventoryDetails, { users, positions, departments }),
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
