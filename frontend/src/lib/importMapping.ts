// Logique pure de l'import de fichiers (validation du fichier, correspondance des colonnes) : testable sans navigateur.
// Reprise de l'ancien projet, adaptée aux réponses de l'API actuelle (`POST /equipments/import/preview` et `/equipments/import`).

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_EXTENSIONS = [".csv", ".xlsx"];

/** Champs d'un équipement acceptés par l'import (même liste que l'API, dans l'ordre d'affichage). */
export const IMPORT_FIELD_LABELS: Record<string, string> = {
  name: "Nom",
  serialNumber: "Numéro de série",
  barcode: "Code-barres",
  brand: "Marque",
  model: "Modèle",
  location: "Emplacement",
  purchaseDate: "Date d'achat",
  purchasePrice: "Prix d'achat",
  warrantyEndDate: "Fin de garantie",
  notes: "Notes",
  category: "Catégorie",
  supplier: "Fournisseur",
  quantity: "Quantité",
  condition: "État (fonctionnel ou non)",
  commissionedAt: "Date de mise en service",
  decommissionedAt: "Date de mise hors service",
  assigneeName: "Mis à la disposition de",
};

export const fieldLabel = (field: string) => IMPORT_FIELD_LABELS[field] ?? field;

/** Un mapping associe l'en-tête d'une colonne du fichier à un champ ; chaîne vide = colonne non importée. */
export type ColumnMapping = Record<string, string>;

export interface ImportRowError {
  row: number;
  message: string;
}

/** Ligne de l'échantillon renvoyé par l'aperçu. */
export interface ImportSampleRow {
  row: number;
  name: string;
  serialNumber: string | null;
  status: string;
  category: string;
  supplier: string | null;
  brand: string | null;
  model: string | null;
  location: string | null;
}

/** Réponse de `POST /equipments/import/preview`. `mapping` va du CHAMP vers l'en-tête (l'inverse de ce qu'on renvoie à l'import). */
export interface ImportPreview {
  headerRow: number;
  headers: string[];
  mapping: Record<string, string>;
  unmappedHeaders: string[];
  ignoredRowCount: number;
  rowCount: number;
  errors: ImportRowError[];
  willCreate: number;
  willBeIncomplete: number;
  sample: ImportSampleRow[];
}

export interface ImportUnassignedRow {
  row: number;
  assigneeName: string;
  reason: string;
  equipmentCount: number;
}

/** Réponse de `POST /equipments/import`. */
export interface ImportResult {
  created: number;
  ignoredRows: number;
  headerRow: number;
  assigned: number;
  unassigned: ImportUnassignedRow[];
}

/** Réponse de `POST /categories/import`. */
export interface CategoryImportResult {
  created: number;
  existing: number;
  duplicatesInFile: number;
  createdNames: string[];
}

const formatSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;

/** Refuse avant tout envoi un fichier que le serveur n'accepterait pas. */
export const validateImportFile = (file: { name: string; size: number }): string | null => {
  const dot = file.name.lastIndexOf(".");
  const extension = dot === -1 ? "" : file.name.slice(dot).toLowerCase();
  if (!IMPORT_EXTENSIONS.includes(extension)) return "Format non pris en charge : choisissez un fichier .csv ou .xlsx.";
  if (file.size === 0) return "Le fichier est vide.";
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return `Fichier trop volumineux (${formatSize(file.size)}) : la taille maximale est de ${formatSize(MAX_IMPORT_FILE_BYTES)}.`;
  }
  return null;
};

/** Point de départ de l'écran : chaque en-tête avec le champ reconnu par le serveur (l'aperçu va du champ vers l'en-tête). */
export const initialMapping = (headers: string[], recognized: Record<string, string>): ColumnMapping => {
  const fieldByHeader = new Map(Object.entries(recognized).map(([field, header]) => [header, field]));
  return Object.fromEntries(headers.map((header) => [header, fieldByHeader.get(header) ?? ""]));
};

/**
 * Champs affectés à plusieurs colonnes : l'API n'en garderait qu'une, l'utilisateur doit trancher.
 * Retourne, pour chaque en-tête concerné, l'autre colonne qui utilise déjà ce champ.
 */
export const findDuplicateFields = (mapping: ColumnMapping): Record<string, string> => {
  const firstHeaderByField = new Map<string, string>();
  const duplicates: Record<string, string> = {};
  for (const [header, field] of Object.entries(mapping)) {
    // Plusieurs colonnes peuvent alimenter les notes : l'API les réunit.
    if (!field || field === "notes") continue;
    const first = firstHeaderByField.get(field);
    if (first === undefined) firstHeaderByField.set(field, header);
    else duplicates[header] = first;
  }
  return duplicates;
};

/** L'API déduit le nom de « marque + modèle » s'il n'y a pas de colonne nom, et à défaut de la catégorie. */
export const hasNameSource = (mapping: ColumnMapping): boolean => {
  const fields = new Set(Object.values(mapping).filter(Boolean));
  return fields.has("name") || fields.has("brand") || fields.has("model") || fields.has("category");
};

/** Phrases décrivant comment le fichier a été lu ; vide quand l'en-tête est en ligne 1 et qu'aucune ligne n'est ignorée. */
export const readingNotes = (info: { headerRow?: number; ignoredRowCount?: number }): string[] => {
  const notes: string[] = [];
  if (info.headerRow && info.headerRow > 1) notes.push(`En-tête détecté en ligne ${info.headerRow} : les lignes au-dessus sont ignorées.`);
  const ignored = info.ignoredRowCount ?? 0;
  if (ignored > 0) notes.push(`${ignored} ligne${ignored > 1 ? "s" : ""} vide${ignored > 1 ? "s" : ""} ignorée${ignored > 1 ? "s" : ""}.`);
  if (notes.length) notes.push("La lecture s'arrête à une ligne « LISTE DES VALEURS… ».");
  return notes;
};

/** Le corps `mapping` envoyé à l'import : uniquement les colonnes associées à un champ. */
export const toMappingPayload = (mapping: ColumnMapping): ColumnMapping => Object.fromEntries(Object.entries(mapping).filter(([, field]) => field));

/** Extrait les erreurs par ligne d'un refus d'import (`error.details = { errors: [{ row, message }] }`). */
export const parseImportErrors = (details: unknown): ImportRowError[] => {
  const list = Array.isArray(details) ? details : (details as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    if (item && typeof item === "object" && typeof (item as ImportRowError).message === "string") {
      const row = (item as ImportRowError).row;
      return [{ row: typeof row === "number" ? row : 0, message: (item as ImportRowError).message }];
    }
    return [];
  });
};
