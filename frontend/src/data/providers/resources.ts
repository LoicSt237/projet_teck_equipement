import { paginate } from "../mock";
import type {
  ApiEquipmentStatus,
  AssignmentStatus,
  Assignment,
  AuditEntry,
  Category,
  DashboardKpis,
  Department,
  Equipment,
  Inventory,
  InventoryDetail,
  MockDb,
  Page,
  Position,
  Role,
  Supplier,
  User,
} from "../types";
import { MockApiError, useResource, type Resource } from "./useResource";

/** Minuscules sans accents : « Écran » se trouve en tapant « ecran » (comme la recherche de l'API). */
export const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const matches = (query: string | undefined, ...fields: Array<string | null | undefined>) => {
  const needle = fold((query ?? "").trim());
  return needle === "" || fields.some((f) => f && fold(f).includes(needle));
};

interface PageQuery {
  page?: number;
  limit?: number;
}

const emptyPage = <T>(page: Page<T>) => page.items.length === 0;
const keyOf = (name: string, query: object) => `${name}:${JSON.stringify(query)}`;

// ------------------------------------------------------------------------------------------------ Tableau de bord

export const useDashboard = (): Resource<DashboardKpis> =>
  useResource("dashboard", (db) => db.dashboard, (d) => d.equipments.total === 0);

// ------------------------------------------------------------------------------------------------ Équipements

export interface EquipmentQuery extends PageQuery {
  q?: string;
  status?: ApiEquipmentStatus;
  categoryId?: string;
}

export function listEquipments(db: MockDb, q: EquipmentQuery): Page<Equipment> {
  const rows = db.equipments.filter(
    (e) =>
      (!q.status || e.status === q.status) &&
      (!q.categoryId || e.categoryId === q.categoryId) &&
      matches(q.q, e.name, e.serialNumber, e.brand, e.model, e.location),
  );
  return paginate(rows, q.page, q.limit);
}

export const useEquipments = (query: EquipmentQuery = {}): Resource<Page<Equipment>> =>
  useResource(keyOf("equipments", query), (db) => listEquipments(db, query), emptyPage);

export const useEquipment = (id: string): Resource<Equipment> =>
  useResource(
    `equipment:${id}`,
    (db) => {
      const found = db.equipments.find((e) => e.id === id);
      if (!found) throw new MockApiError("EQUIPMENT_NOT_FOUND", 404, "Équipement introuvable");
      return found;
    },
    () => false,
  );

export const useCategories = (): Resource<Category[]> => useResource("categories", (db) => db.categories, (c) => c.length === 0);
export const useSuppliers = (): Resource<Supplier[]> => useResource("suppliers", (db) => db.suppliers, (s) => s.length === 0);

// ------------------------------------------------------------------------------------------------ Affectations

export interface AssignmentQuery extends PageQuery {
  q?: string;
  status?: AssignmentStatus;
  equipmentId?: string;
}

export function listAssignments(db: MockDb, q: AssignmentQuery): Page<Assignment> {
  const rows = db.assignments.filter(
    (a) =>
      (!q.status || a.status === q.status) &&
      (!q.equipmentId || a.equipmentId === q.equipmentId) &&
      matches(q.q, a.equipmentName, a.serialNumber, a.assigneeName),
  );
  return paginate(rows, q.page, q.limit);
}

export const useAssignments = (query: AssignmentQuery = {}): Resource<Page<Assignment>> =>
  useResource(keyOf("assignments", query), (db) => listAssignments(db, query), emptyPage);

// ------------------------------------------------------------------------------------------------ Utilisateurs et organisation

export interface UserQuery extends PageQuery {
  q?: string;
  role?: Role;
  isActive?: boolean;
  departmentId?: string;
}

export function listUsers(db: MockDb, q: UserQuery): Page<User> {
  const rows = db.users.filter(
    (u) =>
      (!q.role || u.role === q.role) &&
      (q.isActive === undefined || u.isActive === q.isActive) &&
      (!q.departmentId || u.departmentId === q.departmentId) &&
      matches(q.q, u.firstName, u.lastName, u.email, u.department?.name, u.position?.name),
  );
  return paginate(rows, q.page, q.limit);
}

export const useUsers = (query: UserQuery = {}): Resource<Page<User>> =>
  useResource(keyOf("users", query), (db) => listUsers(db, query), emptyPage);

export interface DepartmentQuery extends PageQuery {
  q?: string;
  isActive?: boolean;
}

export function listDepartments(db: MockDb, q: DepartmentQuery): Page<Department> {
  const rows = db.departments.filter((d) => (q.isActive === undefined || d.isActive === q.isActive) && matches(q.q, d.name, d.description));
  return paginate(rows, q.page, q.limit);
}

export const useDepartments = (query: DepartmentQuery = {}): Resource<Page<Department>> =>
  useResource(keyOf("departments", query), (db) => listDepartments(db, query), emptyPage);

export const usePositions = (departmentId?: string): Resource<Position[]> =>
  useResource(
    `positions:${departmentId ?? "*"}`,
    (db) => db.positions.filter((p) => !departmentId || p.departmentId === departmentId),
    (rows) => rows.length === 0,
  );

// ------------------------------------------------------------------------------------------------ Inventaires

export interface InventoryQuery extends PageQuery {
  status?: Inventory["status"];
}

export function listInventories(db: MockDb, q: InventoryQuery): Page<Inventory> {
  return paginate(db.inventories.filter((i) => !q.status || i.status === q.status), q.page, q.limit);
}

export const useInventories = (query: InventoryQuery = {}): Resource<Page<Inventory>> =>
  useResource(keyOf("inventories", query), (db) => listInventories(db, query), emptyPage);

export const useInventory = (id: string): Resource<InventoryDetail> =>
  useResource(
    `inventory:${id}`,
    (db) => {
      const found = db.inventoryDetails.find((i) => i.id === id);
      if (!found) throw new MockApiError("INVENTORY_NOT_FOUND", 404, "Campagne d'inventaire introuvable");
      return found;
    },
    () => false,
  );

// ------------------------------------------------------------------------------------------------ Audit

export interface AuditQuery extends PageQuery {
  q?: string;
  module?: string;
  action?: string;
}

export function listAuditLogs(db: MockDb, q: AuditQuery): Page<AuditEntry> {
  const rows = db.auditLogs.filter(
    (l) => (!q.module || l.module === q.module) && (!q.action || l.action === q.action) && matches(q.q, l.action, l.actorName, l.entity, l.module),
  );
  return paginate(rows, q.page, q.limit);
}

export const useAuditLogs = (query: AuditQuery = {}): Resource<Page<AuditEntry>> =>
  useResource(keyOf("audit", query), (db) => listAuditLogs(db, query), emptyPage);
