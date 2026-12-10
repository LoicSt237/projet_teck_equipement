import type { FieldErrors } from "../../lib/useForm";
import { formatNumber } from "../../lib/format";

/**
 * Validation du formulaire d'équipement, alignée sur `equipmentCreateSchema` du backend (src/modules/equipment/equipment.schemas.ts) :
 * nom 2–200, numéro de série 3–100, catégorie obligatoire, marque/modèle/code-barres 100 max, emplacement 200 max, notes 2000 max,
 * prix positif, dates ISO, mise hors service non antérieure à la mise en service. Les messages disent quoi faire.
 */

export type EquipmentField =
  | "name"
  | "serialNumber"
  | "categoryId"
  | "supplierId"
  | "brand"
  | "model"
  | "barcode"
  | "location"
  | "status"
  | "condition"
  | "purchaseDate"
  | "purchasePrice"
  | "warrantyEndDate"
  | "commissionedAt"
  | "decommissionedAt"
  | "notes";

/** Ordre d'affichage : le focus va au premier champ invalide dans cet ordre. */
export const EQUIPMENT_FIELDS: readonly EquipmentField[] = [
  "name",
  "serialNumber",
  "categoryId",
  "supplierId",
  "brand",
  "model",
  "barcode",
  "location",
  "status",
  "condition",
  "purchaseDate",
  "purchasePrice",
  "warrantyEndDate",
  "commissionedAt",
  "decommissionedAt",
  "notes",
];

export type EquipmentValues = Record<EquipmentField, string>;

export const EMPTY_EQUIPMENT: EquipmentValues = {
  name: "",
  serialNumber: "",
  categoryId: "",
  supplierId: "",
  brand: "",
  model: "",
  barcode: "",
  location: "",
  status: "AVAILABLE",
  condition: "FONCTIONNEL",
  purchaseDate: "",
  purchasePrice: "",
  warrantyEndDate: "",
  commissionedAt: "",
  decommissionedAt: "",
  notes: "",
};

/** « ASSIGNED » est réservé au module d'affectation : on ne peut pas créer ni modifier un équipement vers ce statut. */
export const SELECTABLE_STATUSES = ["AVAILABLE", "IN_MAINTENANCE", "A_COMPLETER", "RETIRED"] as const;

const MAX = { name: 200, serialNumber: 100, brand: 100, model: 100, barcode: 100, location: 200, notes: 2000 } as const;
const MAX_PRICE = 999_999_999_999.99; // Decimal(14, 2)

/** Espaces ordinaires, insécables (U+00A0) et fines insécables (U+202F), qu'on tolère dans un montant saisi « 850 000 ». */
const SPACES = new RegExp(`[\\s${String.fromCharCode(0x00a0)}${String.fromCharCode(0x202f)}]`, "g");

/** « 850 000 », « 850000,50 » ou « 850000.5 » → nombre ; vide → null ; illisible → NaN. */
export function parsePrice(raw: string): number | null {
  const cleaned = raw.replace(SPACES, "").replace(",", ".");
  if (cleaned === "") return null;
  return /^-?\d+(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isValidDate = (v: string) => ISO_DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

const tooLong = (label: string, max: number) => `${label} ne doit pas dépasser ${formatNumber(max)} caractères.`;

/**
 * @param options.currentStatus statut de l'équipement modifié. « Affecté » n'est accepté que s'il est déjà celui de l'équipement
 *   (le formulaire le verrouille alors) : sans cela, un équipement affecté ne pourrait plus jamais être enregistré.
 */
export function validateEquipment(v: EquipmentValues, options: { currentStatus?: string } = {}): FieldErrors<EquipmentField> {
  const errors: FieldErrors<EquipmentField> = {};
  const name = v.name.trim();
  const serial = v.serialNumber.trim();

  if (name === "") errors.name = "Saisissez le nom de l'équipement.";
  else if (name.length < 2) errors.name = "Le nom doit contenir au moins 2 caractères.";
  else if (name.length > MAX.name) errors.name = tooLong("Le nom", MAX.name);

  if (serial === "") errors.serialNumber = "Saisissez le numéro de série inscrit sur l'équipement.";
  else if (serial.length < 3) errors.serialNumber = "Le numéro de série doit contenir au moins 3 caractères.";
  else if (serial.length > MAX.serialNumber) errors.serialNumber = tooLong("Le numéro de série", MAX.serialNumber);

  if (v.categoryId === "") errors.categoryId = "Choisissez une catégorie.";

  if (v.brand.trim().length > MAX.brand) errors.brand = tooLong("La marque", MAX.brand);
  if (v.model.trim().length > MAX.model) errors.model = tooLong("Le modèle", MAX.model);
  if (v.barcode.trim().length > MAX.barcode) errors.barcode = tooLong("Le code-barres", MAX.barcode);
  if (v.location.trim().length > MAX.location) errors.location = tooLong("L'emplacement", MAX.location);
  if (v.notes.length > MAX.notes) errors.notes = `Les notes ne doivent pas dépasser ${formatNumber(MAX.notes)} caractères (${formatNumber(v.notes.length - MAX.notes)} en trop).`;

  const keepsAssigned = v.status === "ASSIGNED" && options.currentStatus === "ASSIGNED";
  if (!keepsAssigned && !(SELECTABLE_STATUSES as readonly string[]).includes(v.status)) errors.status = "Choisissez un statut dans la liste.";

  const price = parsePrice(v.purchasePrice);
  if (price !== null) {
    if (Number.isNaN(price)) errors.purchasePrice = v.purchasePrice.trim().startsWith("-") ? "Le prix ne peut pas être négatif." : "Saisissez un montant en FCFA, par exemple 850 000.";
    else if (price < 0) errors.purchasePrice = "Le prix ne peut pas être négatif.";
    else if (price > MAX_PRICE) errors.purchasePrice = "Ce montant est trop élevé.";
  }

  for (const key of ["purchaseDate", "warrantyEndDate", "commissionedAt", "decommissionedAt"] as const) {
    if (v[key] !== "" && !isValidDate(v[key])) errors[key] = "Saisissez une date valide.";
  }

  if (!errors.purchaseDate && !errors.warrantyEndDate && v.purchaseDate && v.warrantyEndDate && v.warrantyEndDate < v.purchaseDate) {
    errors.warrantyEndDate = "La garantie ne peut pas se terminer avant la date d'achat.";
  }
  if (!errors.commissionedAt && !errors.decommissionedAt && v.commissionedAt && v.decommissionedAt && v.decommissionedAt < v.commissionedAt) {
    errors.decommissionedAt = "La mise hors service ne peut pas précéder la mise en service.";
  }
  return errors;
}

/** Corps de requête tel que l'API l'attend : textes nettoyés, champs vides à `null`, prix en nombre. */
export function toApiPayload(v: EquipmentValues) {
  const text = (s: string) => (s.trim() === "" ? null : s.trim());
  const price = parsePrice(v.purchasePrice);
  return {
    name: v.name.trim(),
    serialNumber: v.serialNumber.trim(),
    categoryId: v.categoryId,
    supplierId: v.supplierId === "" ? null : v.supplierId,
    brand: text(v.brand),
    model: text(v.model),
    barcode: text(v.barcode),
    location: text(v.location),
    status: v.status,
    condition: v.condition,
    purchaseDate: text(v.purchaseDate),
    purchasePrice: price === null || Number.isNaN(price) ? null : price,
    warrantyEndDate: text(v.warrantyEndDate),
    commissionedAt: text(v.commissionedAt),
    decommissionedAt: text(v.decommissionedAt),
    notes: text(v.notes),
  };
}
