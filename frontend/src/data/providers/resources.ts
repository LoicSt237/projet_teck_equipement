import type { ApiResponse, QueryValue } from "../../api/http";
import { paginate } from "../mock";
import { NOW } from "../mock/helpers";
import { computeGhosts } from "../ghosts";
import { computeReports, type ReportsData } from "../reports";
import type {
  ActiveAssignmentSummary,
  ApiEquipmentStatus,
  AssignmentStatus,
  Assignment,
  AuditEntry,
  Category,
  DashboardKpis,
  Department,
  Equipment,
  Ghost,
  Inventory,
  InventoryDetail,
  MockDb,
  Page,
  Position,
  PublicSheet,
  Role,
  Supplier,
  User,
} from "../types";
import { useMockData } from "./MockDataContext";
import { MockApiError, useResource, type RemoteLoader, type Resource } from "./useResource";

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

// ------------------------------------------------------------------------------------------------ Lecture réelle (mode api)

/** Réponse paginée de l'API → `Page` de l'écran (meta de l'enveloppe, ou une page unique si l'API n'en envoie pas). */
function toPage<T>(response: ApiResponse<T[]>): Page<T> {
  const meta = response.meta ?? { page: 1, limit: response.data.length, total: response.data.length, totalPages: 1 };
  return { items: response.data, meta };
}

/** Chargeur de liste paginée : `GET path?…` avec les paramètres de l'écran traduits en paramètres de l'API. */
const remoteList =
  <T>(path: string, params: Record<string, QueryValue>): RemoteLoader<Page<T>> =>
  async (api, signal) =>
    toPage(await api.get<T[]>(path, { query: params, signal }));

/** Chargeur d'une ressource unique : `GET path`. */
const remoteOne =
  <T>(path: string): RemoteLoader<T> =>
  async (api, signal) =>
    (await api.get<T>(path, { signal })).data;

/** Liste complète pour une liste déroulante (jusqu'à 100 éléments, la limite de l'API), triée par nom. */
const remoteChoices =
  <T>(path: string): RemoteLoader<T[]> =>
  async (api, signal) =>
    (await api.get<T[]>(path, { query: { limit: 100, sortBy: "name", sortOrder: "asc" }, signal })).data;

// ------------------------------------------------------------------------------------------------ Tableau de bord

/** Indicateurs du tableau de bord : `GET /dashboard/kpis` (calculés à la demande, rien n'est stocké côté serveur). */
export const useDashboard = (): Resource<DashboardKpis> =>
  useResource("dashboard", (db) => db.dashboard, (d) => d.equipments.total === 0, { remote: remoteOne<DashboardKpis>("/dashboard/kpis") });

// ------------------------------------------------------------------------------------------------ Équipements

export type EquipmentSortBy = "createdAt" | "name" | "serialNumber" | "status";

export interface EquipmentQuery extends PageQuery {
  q?: string;
  status?: ApiEquipmentStatus;
  categoryId?: string;
  /** Champs triables acceptés par l'API ; par défaut la création la plus récente d'abord. */
  sortBy?: EquipmentSortBy;
  sortOrder?: "asc" | "desc";
  /**
   * Période d'ajout au parc (AAAA-MM-JJ, bornes incluses, jour UTC). **Sans équivalent dans l'API actuelle** (`GET /equipments` n'a pas de filtre de
   * dates) : simulée ici, à ajouter côté backend au recodage (voir ECRANS.md).
   */
  createdFrom?: string;
  createdTo?: string;
}

export function listEquipments(db: MockDb, q: EquipmentQuery): Page<Equipment> {
  const rows = db.equipments.filter(
    (e) =>
      (!q.status || e.status === q.status) &&
      (!q.categoryId || e.categoryId === q.categoryId) &&
      (!q.createdFrom || e.createdAt.slice(0, 10) >= q.createdFrom) &&
      (!q.createdTo || e.createdAt.slice(0, 10) <= q.createdTo) &&
      matches(q.q, e.name, e.serialNumber, e.inventoryNumber, e.brand, e.model, e.location),
  );
  const sortBy = q.sortBy ?? "createdAt";
  const direction = (q.sortOrder ?? (sortBy === "createdAt" ? "desc" : "asc")) === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    const x = a[sortBy];
    const y = b[sortBy];
    const order = x < y ? -1 : x > y ? 1 : 0;
    // À valeur égale, l'identifiant départage : l'ordre est stable d'un chargement à l'autre.
    return (order || (a.id < b.id ? -1 : 1)) * direction;
  });
  return paginate(rows, q.page, q.limit);
}

/**
 * Paramètres de `GET /equipments`. Différences assumées avec les données fictives : l'API cherche dans le nom et le numéro
 * de série seulement (pas la marque, le modèle ni l'emplacement), et le tri par défaut est explicite pour chaque champ.
 */
export function toApiEquipmentQuery(q: EquipmentQuery): Record<string, QueryValue> {
  const sortBy = q.sortBy ?? "createdAt";
  return {
    search: q.q,
    status: q.status,
    categoryId: q.categoryId,
    createdFrom: q.createdFrom,
    createdTo: q.createdTo,
    sortBy,
    sortOrder: q.sortOrder ?? (sortBy === "createdAt" ? "desc" : "asc"),
    page: q.page,
    limit: q.limit,
  };
}

export const useEquipments = (query: EquipmentQuery = {}): Resource<Page<Equipment>> =>
  useResource(keyOf("equipments", query), (db) => listEquipments(db, query), emptyPage, {
    keepPrevious: true,
    remote: remoteList<Equipment>("/equipments", toApiEquipmentQuery(query)),
  });

/** Équipements dont on connaît les identifiants (sélection de la liste) : `POST /equipments/lookup`. Vide : aucun appel. */
export const useEquipmentsByIds = (ids: string[]): Resource<Equipment[]> =>
  useResource(
    `equipments-by-ids:${ids.join(",")}`,
    (db) => ids.map((id) => db.equipments.find((e) => e.id === id)).filter((e): e is Equipment => Boolean(e)),
    () => false,
    {
      remote: async (api, signal) => (ids.length === 0 ? [] : (await api.post<Equipment[]>("/equipments/lookup", { ids }, { signal })).data),
    },
  );

export const useEquipment = (id: string): Resource<Equipment> =>
  useResource(
    `equipment:${id}`,
    (db) => {
      const found = db.equipments.find((e) => e.id === id);
      if (!found) throw new MockApiError("EQUIPMENT_NOT_FOUND", 404, "Équipement introuvable");
      return found;
    },
    () => false,
    { remote: remoteOne<Equipment>(`/equipments/${encodeURIComponent(id)}`) },
  );

/**
 * Fiche publique ouverte par le QR code : mêmes champs que `GET /public/equipments/:id`. Identifiant inconnu ou mal formé : la même
 * erreur 404 (rien ne se devine).
 */
export const usePublicSheet = (id: string): Resource<PublicSheet> =>
  useResource(
    `public-sheet:${id}`,
    (db) => {
      const e = db.equipments.find((x) => x.id === id);
      if (!e) throw new MockApiError("PUBLIC_SHEET_NOT_FOUND", 404, "Fiche introuvable");
      const holder = db.assignments.find((a) => a.equipmentId === e.id && a.status === "ACTIVE");
      return {
        name: e.name,
        category: e.category.name,
        brand: e.brand,
        model: e.model,
        serialNumber: e.serialNumber,
        inventoryNumber: e.inventoryNumber,
        barcode: e.barcode,
        status: e.status,
        condition: e.condition,
        location: e.location,
        imageUrl: e.imageUrl,
        commissionedAt: e.commissionedAt,
        decommissionedAt: e.decommissionedAt,
        warrantyEndDate: e.warrantyEndDate,
        assignee: holder ? { type: holder.assigneeType, name: holder.assigneeName } : null,
      };
    },
    () => false,
    { remote: remoteOne<PublicSheet>(`/public/equipments/${encodeURIComponent(id)}`) },
  );

export const useCategories = (): Resource<Category[]> =>
  useResource("categories", (db) => db.categories, (c) => c.length === 0, { remote: remoteChoices<Category>("/categories") });
export const useSuppliers = (): Resource<Supplier[]> =>
  useResource("suppliers", (db) => db.suppliers, (s) => s.length === 0, { remote: remoteChoices<Supplier>("/suppliers") });

export interface CategoryQuery extends PageQuery {
  q?: string;
}

/** Liste paginée des catégories avec leur nombre d'équipements (écran Catégories). */
export function listCategories(db: MockDb, q: CategoryQuery): Page<Category> {
  const rows = db.categories
    .filter((c) => matches(q.q, c.name, c.description))
    .map((c) => ({ ...c, equipmentCount: db.equipments.filter((e) => e.categoryId === c.id).length }));
  return paginate(rows, q.page, q.limit);
}

export const useCategoryList = (query: CategoryQuery = {}): Resource<Page<Category>> =>
  useResource(keyOf("categories-list", query), (db) => listCategories(db, query), emptyPage, {
    remote: remoteList<Category>("/categories", { search: query.q, sortBy: "name", sortOrder: "asc", page: query.page, limit: query.limit }),
  });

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

/**
 * Paramètres de `GET /assignments`. L'API n'a PAS de recherche textuelle : `q` n'est pas envoyé (l'écran des affectations en tient
 * compte, voir la tâche de branchement). Tri par date d'affectation, la plus récente d'abord.
 */
export function toApiAssignmentQuery(q: AssignmentQuery): Record<string, QueryValue> {
  return { equipmentId: q.equipmentId, status: q.status, sortBy: "assignedAt", sortOrder: "desc", page: q.page, limit: q.limit };
}

/** Affectation en cours d'un équipement (ou `null` s'il n'est pas affecté). Sans identifiant : aucun appel. */
export const useActiveAssignmentFor = (equipmentId: string | null): Resource<Assignment | null> =>
  useResource(
    `assignments-active-for:${equipmentId ?? "-"}`,
    (db) => (equipmentId ? (db.assignments.find((a) => a.equipmentId === equipmentId && a.status === "ACTIVE") ?? null) : null),
    () => false,
    {
      remote: async (api, signal) => {
        if (!equipmentId) return null;
        const { data } = await api.get<Assignment[]>("/assignments", { query: { equipmentId, status: "ACTIVE", limit: 1 }, signal });
        return data[0] ?? null;
      },
    },
  );

/** Nombre d'équipements actuellement détenus par un utilisateur (information avant désactivation). Sans identifiant : aucun appel. */
export const useUserHoldings = (userId: string | null): Resource<number> =>
  useResource(
    `assignments-held-by:${userId ?? "-"}`,
    (db) => (userId ? db.assignments.filter((a) => a.status === "ACTIVE" && a.assigneeType === "USER" && a.assigneeId === userId).length : 0),
    () => false,
    {
      remote: async (api, signal) => {
        if (!userId) return 0;
        const { meta } = await api.get<Assignment[]>("/assignments", { query: { assigneeType: "USER", assigneeId: userId, status: "ACTIVE", limit: 1 }, signal });
        return meta?.total ?? 0;
      },
    },
  );

export const useAssignments = (query: AssignmentQuery = {}): Resource<Page<Assignment>> =>
  useResource(keyOf("assignments", query), (db) => listAssignments(db, query), emptyPage, {
    remote: remoteList<Assignment>("/assignments", toApiAssignmentQuery(query)),
  });

/**
 * Affectations en cours, une par équipement (`GET /assignments/active-summary`) : sert aux indicateurs (retards, retours proches)
 * sans paginer. Mode mock : dérivé des affectations fictives.
 */
export const useActiveAssignments = (): Resource<ActiveAssignmentSummary[]> =>
  useResource(
    "assignments-active-summary",
    (db) =>
      db.assignments
        .filter((a) => a.status === "ACTIVE")
        .map((a) => ({
          assignmentId: a.id,
          equipmentId: a.equipmentId,
          equipmentName: a.equipmentName ?? null,
          serialNumber: a.serialNumber ?? null,
          assigneeType: a.assigneeType,
          assigneeId: a.assigneeId,
          assigneeName: a.assigneeName ?? null,
          assignedAt: a.assignedAt,
          expectedReturnAt: a.expectedReturnAt,
        })),
    () => false,
    { remote: remoteOne<ActiveAssignmentSummary[]>("/assignments/active-summary") },
  );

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

/** Paramètres de `GET /users` : recherche dans prénom, nom et e-mail ; tri par nom de famille. */
export function toApiUserQuery(q: UserQuery): Record<string, QueryValue> {
  return { search: q.q, role: q.role, isActive: q.isActive, departmentId: q.departmentId, sortBy: "lastName", sortOrder: "asc", page: q.page, limit: q.limit };
}

export const useUsers = (query: UserQuery = {}): Resource<Page<User>> =>
  useResource(keyOf("users", query), (db) => listUsers(db, query), emptyPage, { remote: remoteList<User>("/users", toApiUserQuery(query)) });

export interface DepartmentQuery extends PageQuery {
  q?: string;
  isActive?: boolean;
}

export function listDepartments(db: MockDb, q: DepartmentQuery): Page<Department> {
  const rows = db.departments.filter((d) => (q.isActive === undefined || d.isActive === q.isActive) && matches(q.q, d.name, d.description));
  return paginate(rows, q.page, q.limit);
}

/** Paramètres de `GET /departments` : l'API ne filtre pas sur « actif » (`isActive` n'est donc pas envoyé), tri par nom. */
export function toApiDepartmentQuery(q: DepartmentQuery): Record<string, QueryValue> {
  return { search: q.q, sortBy: "name", sortOrder: "asc", page: q.page, limit: q.limit };
}

export const useDepartments = (query: DepartmentQuery = {}): Resource<Page<Department>> =>
  useResource(keyOf("departments", query), (db) => listDepartments(db, query), emptyPage, {
    remote: remoteList<Department>("/departments", toApiDepartmentQuery(query)),
  });

export const usePositions = (departmentId?: string): Resource<Position[]> =>
  useResource(
    `positions:${departmentId ?? "*"}`,
    (db) => db.positions.filter((p) => !departmentId || p.departmentId === departmentId),
    (rows) => rows.length === 0,
    {
      remote: async (api, signal) =>
        (await api.get<Position[]>("/positions", { query: { departmentId, limit: 100, sortBy: "name", sortOrder: "asc" }, signal })).data,
    },
  );

// ------------------------------------------------------------------------------------------------ Inventaires

export interface InventoryQuery extends PageQuery {
  status?: Inventory["status"];
}

export function listInventories(db: MockDb, q: InventoryQuery): Page<Inventory> {
  return paginate(db.inventories.filter((i) => !q.status || i.status === q.status), q.page, q.limit);
}

/** Paramètres de `GET /inventories` : campagnes les plus récentes d'abord. */
export function toApiInventoryQuery(q: InventoryQuery): Record<string, QueryValue> {
  return { status: q.status, sortBy: "startedAt", sortOrder: "desc", page: q.page, limit: q.limit };
}

export const useInventories = (query: InventoryQuery = {}): Resource<Page<Inventory>> =>
  useResource(keyOf("inventories", query), (db) => listInventories(db, query), emptyPage, {
    remote: remoteList<Inventory>("/inventories", toApiInventoryQuery(query)),
  });

export const useInventory = (id: string): Resource<InventoryDetail> =>
  useResource(
    `inventory:${id}`,
    (db) => {
      const found = db.inventoryDetails.find((i) => i.id === id);
      if (!found) throw new MockApiError("INVENTORY_NOT_FOUND", 404, "Campagne d'inventaire introuvable");
      return found;
    },
    () => false,
    { remote: remoteOne<InventoryDetail>(`/inventories/${encodeURIComponent(id)}`) },
  );

/** Équipements « fantômes » (introuvables aux deux derniers inventaires, ou non vérifiés depuis `months` mois). */
export const useGhosts = (months = 6): Resource<Ghost[]> =>
  useResource(
    `ghosts:${months}`,
    (db) => computeGhosts(db.equipments, db.assignments, db.inventoryDetails, NOW, months),
    (list) => list.length === 0,
    { remote: async (api, signal) => (await api.get<Ghost[]>("/inventories/ghosts", { query: { months }, signal })).data },
  );

/** Comme `useInventory`, mais sans campagne choisie (`null`) : aucun appel, résultat `null`. Sert au mode inventaire du scanner. */
export const useOptionalInventory = (id: string | null): Resource<InventoryDetail | null> =>
  useResource(
    `inventory:${id ?? "-"}`,
    (db) => (id ? (db.inventoryDetails.find((i) => i.id === id) ?? null) : null),
    () => false,
    { remote: async (api, signal) => (id ? (await api.get<InventoryDetail>(`/inventories/${encodeURIComponent(id)}`, { signal })).data : null) },
  );

// ------------------------------------------------------------------------------------------------ Rapports

/** Rapports calculés depuis /equipments et /assignments (aucune route dédiée côté API). */
export function useReports(): Resource<ReportsData> {
  const { now } = useMockData();
  return useResource(`reports:${now}`, (db) => computeReports(db, now), (r) => r.equipmentCount === 0);
}

// ------------------------------------------------------------------------------------------------ Audit

export interface AuditQuery extends PageQuery {
  q?: string;
  module?: string;
  action?: string;
  /** Jour exact (AAAA-MM-JJ, UTC), comme le paramètre `date` de l'API. */
  date?: string;
}

export function listAuditLogs(db: MockDb, q: AuditQuery): Page<AuditEntry> {
  const rows = db.auditLogs.filter(
    (l) => (!q.module || l.module === q.module) && (!q.action || l.action === q.action) && (!q.date || l.createdAt.slice(0, 10) === q.date) && matches(q.q, l.action, l.actorName, l.entity, l.module),
  );
  return paginate(rows, q.page, q.limit);
}

/**
 * Paramètres de `GET /audit-logs` : `module` s'appelle `category` côté API, qui n'a pas de filtre sur l'action (`action` n'est donc pas
 * envoyé) et trie toujours du plus récent au plus ancien.
 */
export function toApiAuditQuery(q: AuditQuery): Record<string, QueryValue> {
  return { search: q.q, category: q.module, date: q.date, page: q.page, limit: q.limit };
}

export const useAuditLogs = (query: AuditQuery = {}): Resource<Page<AuditEntry>> =>
  useResource(keyOf("audit", query), (db) => listAuditLogs(db, query), emptyPage, { remote: remoteList<AuditEntry>("/audit-logs", toApiAuditQuery(query)) });
