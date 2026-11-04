import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildEquipmentDrafts,
  makeHeaderMatcher,
  normalizeHeader,
  resolveColumnMapping,
  resolveNotesHeaders,
} from "./equipment-row.mapper";
import { readSpreadsheet, type SheetRow } from "./spreadsheet.reader";

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, "../../../tests/fixtures", name));

async function readInventory() {
  const sheet = await readSpreadsheet(fixture("inventaire-exemple.csv"), "inventaire-exemple.csv", {
    detectHeaderRow: true,
    isKnownHeader: makeHeaderMatcher(),
  });
  const mapping = resolveColumnMapping(sheet.headers);
  const built = buildEquipmentDrafts(sheet.rows, mapping, resolveNotesHeaders(sheet.headers));
  return { sheet, mapping, ...built };
}

describe("équipements générés depuis le fichier d'inventaire", () => {
  it("produit 6 équipements sans erreur (quantité 3 comprise), tous à compléter", async () => {
    const { drafts, errors } = await readInventory();
    expect(errors).toEqual([]);
    expect(drafts).toHaveLength(6);
    expect(drafts.every((d) => d.status === "A_COMPLETER" && d.serialNumber.startsWith("TMP-"))).toBe(true);
  });

  it("quantité 10 sans numéro de série → dix équipements distincts à compléter", () => {
    const { drafts } = buildEquipmentDrafts([{ rowNumber: 2, values: { Cat: "CHAISE", Qte: "10" } }], {
      category: "Cat",
      quantity: "Qte",
    });
    expect(drafts).toHaveLength(10);
    expect(new Set(drafts.map((d) => d.serialNumber)).size).toBe(10);
    expect(drafts.every((d) => d.status === "A_COMPLETER")).toBe(true);
  });

  it("nom de repli : marque et modèle, marque seule, ou catégorie pour le mobilier", async () => {
    const { drafts } = await readInventory();
    expect([...new Set(drafts.map((d) => d.name))]).toEqual(["LG HS-C1865SA4", "HP", "CHAISE", "ARMOIRE"]);
  });

  it("le montant est un prix unitaire porté par chaque équipement de la ligne", async () => {
    const { drafts } = await readInventory();
    const chairs = drafts.filter((d) => d.name === "CHAISE");
    expect(chairs).toHaveLength(3);
    expect(chairs.every((d) => d.purchasePrice === 19500)).toBe(true);
    expect(drafts.find((d) => d.name === "ARMOIRE")?.purchasePrice).toBe(81250);
  });

  it("retire les parenthèses du code-barres", async () => {
    const { drafts } = await readInventory();
    expect([...new Set(drafts.map((d) => d.barcode))]).toEqual([
      "Equ-Cli-001",
      "Inf-Cla-001",
      "Mob-Cha-002",
      "Mob-Arm-001",
    ]);
  });

  it("réunit caractéristiques et observations dans les notes", async () => {
    const { drafts } = await readInventory();
    expect(drafts.find((d) => d.name === "HP")?.notes).toBe("CLAVIER USB | RECENT");
    expect(drafts.find((d) => d.name === "CHAISE")?.notes).toBe("CHAISE EN TISSU ROUGE");
    expect(drafts.find((d) => d.name === "ARMOIRE")?.notes).toBe("DIMENSION (198X120X45 CM)\nARMOIRE METALLIQUE");
  });

  it("lit « DATE D'ACQUISITION » comme date d'achat et l'état NON-FONCTIONNEL", async () => {
    const { drafts, mapping } = await readInventory();
    expect(mapping.purchaseDate).toBe("DATE D'ACQUISITION");
    expect(drafts.find((d) => d.name === "ARMOIRE")?.purchaseDate?.toISOString().slice(0, 10)).toBe("2009-01-09");
    expect(drafts.find((d) => d.name === "LG HS-C1865SA4")?.condition).toBe("NON_FONCTIONNEL");
  });

  it("« IDENTIFIANT » n'est associé à aucun champ", async () => {
    const { mapping } = await readInventory();
    expect(Object.values(mapping)).not.toContain("IDENTIFIANT");
  });
});

describe("règles du mapper", () => {
  const priceOf = (text: string) => {
    const { drafts, errors } = buildEquipmentDrafts([{ rowNumber: 2, values: { Nom: "X", Prix: text } }], {
      name: "Nom",
      purchasePrice: "Prix",
    });
    return { price: drafts[0]?.purchasePrice, errors: errors.map((e) => e.message) };
  };

  it("normalise les en-têtes sans casse, accents ni ponctuation", () => {
    expect(normalizeHeader("N° de série")).toBe("N DE SERIE");
    expect(normalizeHeader("Mis à la disposition de ")).toBe("MIS A LA DISPOSITION DE");
  });

  it("monnaie explicite : « . », « , » ou espace sont des séparateurs de milliers", () => {
    expect(priceOf("19.500 F").price).toBe(19500);
    expect(priceOf("81.250 F").price).toBe(81250);
    expect(priceOf("1 250 000 FCFA").price).toBe(1250000);
    expect(priceOf("12,500 xaf").price).toBe(12500);
    expect(priceOf("500 F").price).toBe(500);
  });

  it("monnaie explicite : un vrai décimal reste décimal", () => {
    expect(priceOf("19,50 F").price).toBe(19.5);
  });

  it("sans monnaie, la lecture est inchangée", () => {
    expect(priceOf("19.5").price).toBe(19.5);
    expect(priceOf("1 249,90").price).toBe(1249.9);
    expect(priceOf("189").price).toBe(189);
  });

  it("un montant illisible est refusé", () => {
    expect(priceOf("sur devis").errors).toEqual(["Prix invalide"]);
    expect(priceOf("F").errors).toEqual(["Prix invalide"]);
  });

  it("notes : deux colonnes, une seule, ou aucune", () => {
    const row = (values: SheetRow) => ({ rowNumber: 2, values: { Nom: "X", ...values } });
    const both = buildEquipmentDrafts([row({ A: "a", B: "b" })], { name: "Nom" }, ["A", "B"]).drafts[0];
    const onlyB = buildEquipmentDrafts([row({ A: null, B: "b" })], { name: "Nom" }, ["A", "B"]).drafts[0];
    const none = buildEquipmentDrafts([row({ A: null, B: null })], { name: "Nom" }, ["A", "B"]).drafts[0];
    expect(both?.notes).toBe("a | b");
    expect(onlyB?.notes).toBe("b");
    expect(none?.notes).toBeNull();
  });

  it("resolveNotesHeaders : toutes les colonnes de notes, dans l'ordre du fichier", () => {
    expect(resolveNotesHeaders(["MARQUE", "CARACTERISTIQUES", "OBSERVATIONS / HISTORIQUE"])).toEqual([
      "CARACTERISTIQUES",
      "OBSERVATIONS / HISTORIQUE",
    ]);
    expect(resolveNotesHeaders(["Nom", "Marque"])).toEqual([]);
  });

  it("nom de repli : la catégorie ; sans catégorie, « Nom manquant »", () => {
    const rows = [
      { rowNumber: 2, values: { Categorie: "CHAISE", Quantite: null } },
      { rowNumber: 3, values: { Categorie: null, Quantite: "1" } },
    ];
    const { drafts, errors } = buildEquipmentDrafts(rows, { category: "Categorie", quantity: "Quantite" });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.name).toBe("CHAISE");
    expect(errors.map((e) => e.row)).toEqual([3]);
    expect(errors[0]?.message).toMatch(/^Nom manquant/);
  });

  it("code-barres : « () » vaut vide, un code sans parenthèses est inchangé", () => {
    const barcodeOf = (text: string) =>
      buildEquipmentDrafts([{ rowNumber: 2, values: { Nom: "X", Code: text } }], { name: "Nom", barcode: "Code" })
        .drafts[0]?.barcode;
    expect(barcodeOf("(Inf-Cla-001)")).toBe("Inf-Cla-001");
    expect(barcodeOf("()")).toBeNull();
    expect(barcodeOf("3700000000011")).toBe("3700000000011");
  });

  it("date en texte libre non interprétable → erreur avec la ligne", () => {
    const { drafts, errors } = buildEquipmentDrafts(
      [{ rowNumber: 7, values: { Nom: "X", Achat: "bientôt" } }],
      { name: "Nom", purchaseDate: "Achat" },
    );
    expect(drafts).toHaveLength(0);
    expect(errors).toEqual([{ row: 7, message: "Date d'achat invalide" }]);
  });

  it("mise hors service avant mise en service → erreur", () => {
    const { errors } = buildEquipmentDrafts(
      [{ rowNumber: 2, values: { Nom: "X", D1: "01/02/2024", D2: "01/01/2024" } }],
      { name: "Nom", commissionedAt: "D1", decommissionedAt: "D2" },
    );
    expect(errors[0]?.message).toMatch(/mise hors service/);
  });

  it("numéro de série en doublon dans le fichier → erreur avec la première ligne", () => {
    const rows = [
      { rowNumber: 2, values: { Nom: "A", SN: "S-1" } },
      { rowNumber: 3, values: { Nom: "B", SN: "S-1" } },
    ];
    const { errors } = buildEquipmentDrafts(rows, { name: "Nom", serialNumber: "SN" });
    expect(errors).toEqual([{ row: 3, message: expect.stringContaining("ligne 2") }]);
  });

  it("le bénéficiaire lu est conservé dans le brouillon (colonne « mis à la disposition de »)", () => {
    const sheetHeaders = ["Nom", "MIS A LA DIPOSITION DE "];
    const mapping = resolveColumnMapping(sheetHeaders);
    const { drafts } = buildEquipmentDrafts(
      [{ rowNumber: 2, values: { Nom: "X", "MIS A LA DIPOSITION DE ": "Awa Diallo" } }],
      mapping,
    );
    expect(drafts[0]?.assigneeName).toBe("Awa Diallo");
  });
});
