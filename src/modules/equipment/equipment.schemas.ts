import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

export const EQUIPMENT_STATUSES = ["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED", "A_COMPLETER"] as const;
export const EQUIPMENT_CONDITIONS = ["FONCTIONNEL", "NON_FONCTIONNEL"] as const;

const uuid = z.string().uuid("Identifiant invalide");
const text = (max: number) => z.string().trim().max(max).nullable().optional();
/** Date ISO (« 2026-03-15 ») ou date-heure ISO, convertie en Date. */
const dateInput = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], { error: "Date invalide (format ISO attendu)" })
  .transform((v) => new Date(v))
  .nullable()
  .optional();

export const idParams = z.object({ id: uuid });

// ---------------------------------------------------------------------------
// Équipements
// ---------------------------------------------------------------------------
const equipmentBase = z.object({
  name: z.string({ error: "Nom requis" }).trim().min(2, "2 caractères minimum").max(200),
  serialNumber: z.string({ error: "Numéro de série requis" }).trim().min(3, "3 caractères minimum").max(100),
  categoryId: uuid,
  supplierId: uuid.nullable().optional(),
  brand: text(100),
  model: text(100),
  barcode: text(100),
  location: text(200),
  purchaseDate: dateInput,
  purchasePrice: z.number().min(0, "Prix négatif").nullable().optional(),
  warrantyEndDate: dateInput,
  notes: text(2000),
  status: z.enum(EQUIPMENT_STATUSES, { error: `Statut inconnu (${EQUIPMENT_STATUSES.join(", ")})` }).optional(),
  condition: z.enum(EQUIPMENT_CONDITIONS, { error: `État inconnu (${EQUIPMENT_CONDITIONS.join(", ")})` }).optional(),
  commissionedAt: dateInput,
  decommissionedAt: dateInput,
});

/** La mise hors service ne peut pas précéder la mise en service lorsque les deux sont fournies. */
const datesCoherent = (v: { commissionedAt?: Date | null; decommissionedAt?: Date | null }) =>
  !v.commissionedAt || !v.decommissionedAt || v.decommissionedAt >= v.commissionedAt;
const datesIssue = {
  message: "La mise hors service ne peut pas précéder la mise en service",
  path: ["decommissionedAt"],
};

export const equipmentCreateSchema = equipmentBase.refine(datesCoherent, datesIssue);
export const equipmentUpdateSchema = equipmentBase
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier")
  .refine(datesCoherent, datesIssue);

const calendarDate = z.iso.date({ error: "Date invalide (AAAA-MM-JJ attendu)" });

export const equipmentListQuery = paginationSchema
  .extend({
    search: z.string().trim().optional(),
    status: z.enum(EQUIPMENT_STATUSES).optional(),
    categoryId: uuid.optional(),
    supplierId: uuid.optional(),
    /** Période d'ajout au parc, bornes incluses (jours calendaires UTC). */
    createdFrom: calendarDate.optional(),
    createdTo: calendarDate.optional(),
    sortBy: z.enum(["createdAt", "name", "serialNumber", "status"]).default("createdAt"),
  })
  .refine((v) => !v.createdFrom || !v.createdTo || v.createdTo >= v.createdFrom, {
    path: ["createdTo"],
    message: "La date de fin doit être le même jour ou après la date de début",
  });

export const lookupSchema = z.object({ ids: z.array(uuid).min(1, "Au moins un identifiant").max(500, "500 identifiants maximum") });

export const batchStatusSchema = z.object({
  ids: z.array(uuid).min(1).max(500),
  status: z.enum(EQUIPMENT_STATUSES, { error: `Statut inconnu (${EQUIPMENT_STATUSES.join(", ")})` }),
});

// ---------------------------------------------------------------------------
// Catégories
// ---------------------------------------------------------------------------
const categoryBase = z.object({
  name: z.string({ error: "Nom requis" }).trim().min(2, "2 caractères minimum").max(100),
  description: text(500),
});
export const categoryCreateSchema = categoryBase;
export const categoryUpdateSchema = categoryBase.partial().refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier");
export const categoryListQuery = paginationSchema.extend({
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  search: z.string().trim().optional(),
  sortBy: z.enum(["name", "createdAt"]).default("name"),
});

// ---------------------------------------------------------------------------
// Fournisseurs
// ---------------------------------------------------------------------------
const supplierBase = z.object({
  name: z.string({ error: "Nom requis" }).trim().min(2, "2 caractères minimum").max(150),
  contact: text(150),
  email: z.string().trim().email("E-mail invalide").max(200).nullable().optional(),
  phone: text(50),
  address: text(300),
});
export const supplierCreateSchema = supplierBase;
export const supplierUpdateSchema = supplierBase.partial().refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier");
export const supplierListQuery = paginationSchema.extend({
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  search: z.string().trim().optional(),
  sortBy: z.enum(["name", "createdAt"]).default("name"),
});

export type EquipmentCreate = z.infer<typeof equipmentCreateSchema>;
export type EquipmentUpdate = z.infer<typeof equipmentUpdateSchema>;
export type EquipmentListQuery = z.infer<typeof equipmentListQuery>;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];
export type CategoryCreate = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;
export type CategoryListQuery = z.infer<typeof categoryListQuery>;
export type SupplierCreate = z.infer<typeof supplierCreateSchema>;
export type SupplierUpdate = z.infer<typeof supplierUpdateSchema>;
export type SupplierListQuery = z.infer<typeof supplierListQuery>;
