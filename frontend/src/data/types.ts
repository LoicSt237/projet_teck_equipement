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
  /** Nombre d'équipements de la catégorie (fourni par l'API ; calculé en mode mock). */
  equipmentCount?: number;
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
  /** Numéro d'inventaire attribué par le serveur (« INV-0042 »), jamais modifiable. */
  inventoryNumber: string;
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

/** Fiche publique d'un équipement (`GET /public/equipments/:id`, sans connexion) : liste blanche de champs, aucun champ interne. */
export interface PublicSheet {
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  serialNumber: string;
  inventoryNumber: string;
  barcode: string | null;
  status: ApiEquipmentStatus;
  condition: EquipmentCondition;
  location: string | null;
  imageUrl: string | null;
  commissionedAt: string | null;
  decommissionedAt: string | null;
  warrantyEndDate: string | null;
  assignee: { type: AssigneeType; name: string | null } | null;
}

/** Équipement « fantôme » (`GET /inventories/ghosts`) : introuvable aux deux derniers inventaires, ou affecté et non vérifié depuis longtemps. */
export interface Ghost {
  equipmentId: string;
  name: string;
  serialNumber: string;
  inventoryNumber: string;
  location: string | null;
  reason: "MISSING_TWICE" | "NOT_VERIFIED";
  missedInventories: number;
  lastVerifiedAt: string | null;
  monthsSinceVerified: number;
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
  /** Trouvées au bon endroit. */
  verified: number;
  /** Trouvées dans une autre localisation que celle enregistrée. */
  otherLocation: number;
  /** Introuvables (pointées sans être trouvées ; à la clôture, les lignes jamais pointées s'y ajoutent). */
  notFound: number;
  /** Pas encore pointées (campagne en cours). */
  unverified: number;
}

/** Résultat d'une ligne de campagne, déduit par l'API. */
export type InventoryResult = "VERIFIED" | "OTHER_LOCATION" | "NOT_FOUND" | "UNVERIFIED";

export interface Inventory {
  id: string;
  title: string;
  status: InventoryStatus;
  startedAt: string;
  endedAt: string | null;
  createdById: string | null;
  /** Service concerné quand la campagne a été lancée pour un département. */
  departmentId: string | null;
  createdAt: string;
  updatedAt: string;
  totals: InventoryTotals;
}

export interface InventoryItem {
  id: string;
  equipmentId: string;
  equipmentName: string | null;
  serialNumber: string | null;
  inventoryNumber: string | null;
  /** Localisation enregistrée pour l'équipement. */
  expectedLocation: string | null;
  found: boolean;
  note: string | null;
  checkedAt: string | null;
  /** Localisation constatée, seulement quand elle diffère de celle enregistrée. */
  foundLocation: string | null;
  result: InventoryResult;
}

export interface InventoryDetail extends Inventory {
  createdByName: string | null;
  departmentName: string | null;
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
  /** `ghostEquipments` : seulement pour les rôles qui lisent les inventaires. */
  inventories: { inProgress: number; ghostEquipments?: number };
  /** Vue d'ensemble : groupes disjoints dont la somme égale le total, valeur d'achat du parc, services qui détiennent le plus. */
  overview: {
    situation: { inService: number; inStock: number; inMaintenance: number; broken: number; retired: number; toComplete: number };
    parkValue: { total: number; pricedCount: number; unpricedCount: number; currency: "FCFA" };
    topDepartments: Array<{ departmentId: string; name: string; count: number }>;
  };
  labels: { status: Record<ApiEquipmentStatus, string>; assigneeType: Record<AssigneeType, string> };
  updatedAt: string;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Une ligne de `GET /assignments/active-summary` : une entrée par équipement actuellement affecté. */
export interface ActiveAssignmentSummary {
  assignmentId: string;
  equipmentId: string;
  equipmentName: string | null;
  serialNumber: string | null;
  assigneeType: AssigneeType;
  assigneeId: string;
  assigneeName: string | null;
  assignedAt: string;
  expectedReturnAt: string | null;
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
