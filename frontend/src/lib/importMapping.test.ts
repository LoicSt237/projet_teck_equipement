import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_FILE_BYTES,
  findDuplicateFields,
  hasNameSource,
  initialMapping,
  parseImportErrors,
  readingNotes,
  toMappingPayload,
  validateImportFile,
} from "./importMapping";

describe("validateImportFile", () => {
  it("accepte .csv et .xlsx, sans tenir compte de la casse", () => {
    expect(validateImportFile({ name: "parc.csv", size: 10 })).toBeNull();
    expect(validateImportFile({ name: "PARC.XLSX", size: 10 })).toBeNull();
  });
  it("refuse un autre format ou un nom sans extension", () => {
    expect(validateImportFile({ name: "parc.pdf", size: 10 })).toMatch(/Format non pris en charge/);
    expect(validateImportFile({ name: "parc", size: 10 })).toMatch(/Format non pris en charge/);
  });
  it("refuse un fichier vide ou trop volumineux, en citant la taille", () => {
    expect(validateImportFile({ name: "a.csv", size: 0 })).toBe("Le fichier est vide.");
    expect(validateImportFile({ name: "a.csv", size: MAX_IMPORT_FILE_BYTES + 1 })).toMatch(/trop volumineux.*5,0 Mo/);
    expect(validateImportFile({ name: "a.csv", size: MAX_IMPORT_FILE_BYTES })).toBeNull();
  });
});

describe("correspondance des colonnes", () => {
  it("initialMapping inverse la réponse de l'aperçu (champ → en-tête) en en-tête → champ, '' si non reconnu", () => {
    expect(initialMapping(["Désignation", "N° série", "Autre"], { name: "Désignation", serialNumber: "N° série" })).toEqual({
      Désignation: "name",
      "N° série": "serialNumber",
      Autre: "",
    });
  });
  it("findDuplicateFields signale le second en-tête d'un même champ, mais pas les notes ni les colonnes ignorées", () => {
    expect(findDuplicateFields({ A: "name", B: "name", C: "", D: "", E: "notes", F: "notes" })).toEqual({ B: "A" });
  });
  it("hasNameSource accepte nom, marque, modèle ou catégorie", () => {
    expect(hasNameSource({ A: "serialNumber" })).toBe(false);
    for (const field of ["name", "brand", "model", "category"]) expect(hasNameSource({ A: field })).toBe(true);
  });
  it("toMappingPayload ne garde que les colonnes associées", () => {
    expect(toMappingPayload({ A: "name", B: "", C: "brand" })).toEqual({ A: "name", C: "brand" });
  });
});

describe("lecture du fichier", () => {
  it("readingNotes : rien d'anormal → aucune phrase ; en-tête décalé et lignes vides → phrases accordées", () => {
    expect(readingNotes({ headerRow: 1, ignoredRowCount: 0 })).toEqual([]);
    expect(readingNotes({ headerRow: 3, ignoredRowCount: 1 })).toEqual([
      "En-tête détecté en ligne 3 : les lignes au-dessus sont ignorées.",
      "1 ligne vide ignorée.",
      "La lecture s'arrête à une ligne « LISTE DES VALEURS… ».",
    ]);
    expect(readingNotes({ ignoredRowCount: 2 })[0]).toBe("2 lignes vides ignorées.");
  });
  it("parseImportErrors lit details.errors (forme de l'API) ou une liste directe, et ignore le reste", () => {
    const errors = [{ row: 4, message: "Numéro de série en double" }, { message: "Sans ligne" }, { row: 5 }, null];
    expect(parseImportErrors({ errors })).toEqual([
      { row: 4, message: "Numéro de série en double" },
      { row: 0, message: "Sans ligne" },
    ]);
    expect(parseImportErrors(errors)).toHaveLength(2);
    expect(parseImportErrors(undefined)).toEqual([]);
    expect(parseImportErrors("x")).toEqual([]);
  });
});
