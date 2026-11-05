/**
 * Types des données, au format des RÉPONSES de l'API actuelle (prisma/schema.prisma + services des modules).
 * Les dates sont des chaînes ISO (JSON), les montants des nombres, les clés d'image sont exposées par URL.
 * Au recodage du frontend, ces types restent : seuls les fournisseurs de données changent (voir src/data/providers).
 */

export type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";
/** Statuts d'un équipement renvoyés par l'API. NB : « perdu » n'existe pas comme statut (seulement comme état de retour). */
export type ApiEquipmentStatus = "AVAILABLE" | "ASSIGNED" | "IN_MAINTENANCE" | "RETIRED" | "A_COMPLETER";
export type EquipmentCondition = "FONCTIONNEL" | "NON_FONCTIONNEL";
export type AssigneeType = "USER" | "DEPARTMENT" | "POSITION";
export type AssignmentStatus = "ACTIVE" | "RETURNED" | "TRANSFERRED";
export type ReturnCondition = "GOOD" | "DAMAGED" | "LOST";
export type InventoryStatus = "IN_PROGRESS" | "COMPLETED";

export interface NamedRef {
  id: string;
  name: string;
}

export interface User {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  firstName: string;
  lastName: string;
  phone: string | null;
  country: string | null;
  departmentId: string | null;
  positionId: string | null;
  createdAt: string;
  updatedAt: string;
  department: NamedRef | null;
  position: NamedRef | null;
  avatarUrl: string | null;
}

export interface Department {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count: { positions: number; users: number };
}

export interface Position {
  id: string;
  name: string;
  description: string | null;
  departmentId: string;
  createdAt: string;
  updatedAt: string;
  department: NamedRef;
}

export interface Category {
  id: string;
  name: string;
  nameKey: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Equipment {
  id: string;
  name: string;
  serialNumber: string;
  categoryId: string;
  supplierId: string | null;
  brand: string | null;
  model: string | null;
  barcode: string | null;
  location: string | null;
  purchaseDate: string | null;
  /** Montant en FCFA (nombre, pas de chaîne). */
  purchasePrice: number | null;
  warrantyEndDate: string | null;
  notes: string | null;
  status: ApiEquipmentStatus;
  condition: EquipmentCondition;
  commissionedAt: string | null;
  decommissionedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: NamedRef;
  supplier: NamedRef | null;
  imageUrl: string | null;
}

export interface ReturnRecord {
  id: string;
  assignmentId: string;
  condition: ReturnCondition;
  notes: string | null;
  returnedAt: string;
  returnedById: string | null;
}

export interface Assignment {
  id: string;
  equipmentId: string;
  assigneeType: AssigneeType;
  assigneeId: string;
  status: AssignmentStatus;
  assignedAt: string;
  expectedReturnAt: string | null;
  conditionOnAssign: string | null;
  notes: string | null;
  assignedById: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
  returnRecord: ReturnRecord | null;
  /** Noms résolus par l'API (null si l'équipement ou le bénéficiaire n'existe plus). */
  equipmentName: string | null;
  serialNumber: string | null;
  assigneeName: string | null;
}

export interface InventoryTotals {
  total: number;
  found: number;
  missing: number;
}

export interface Inventory {
  id: string;
  title: string;
  status: InventoryStatus;
  startedAt: string;
  endedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  totals: InventoryTotals;
}

export interface InventoryItem {
  id: string;
  equipmentId: string;
  equipmentName: string | null;
  serialNumber: string | null;
  found: boolean;
  note: string | null;
  checkedAt: string | null;
}

export interface InventoryDetail extends Inventory {
  createdByName: string | null;
  items: InventoryItem[];
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  actorId: string | null;
  actorName: string | null;
  module: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardKpis {
  equipments: {
    total: number;
    /** Seuls les statuts présents apparaissent (base vide : objet vide). */
    byStatus: Partial<Record<ApiEquipmentStatus, number>>;
    byCategory: Array<{ categoryId: string; name: string; total: number; available: number }>;
  };
  assignments: {
    active: number;
    byAssigneeType: Record<AssigneeType, number>;
  };
  inventories: { inProgress: number };
  labels: { status: Record<ApiEquipmentStatus, string>; assigneeType: Record<AssigneeType, string> };
  updatedAt: string;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Réponse paginée : `data` + `meta` de l'enveloppe API, réunis. */
export interface Page<T> {
  items: T[];
  meta: PageMeta;
}

/** Jeu de données complet d'une « base » fictive. */
export interface MockDb {
  users: User[];
  departments: Department[];
  positions: Position[];
  categories: Category[];
  suppliers: Supplier[];
  equipments: Equipment[];
  assignments: Assignment[];
  inventories: Inventory[];
  inventoryDetails: InventoryDetail[];
  auditLogs: AuditEntry[];
  dashboard: DashboardKpis;
}
