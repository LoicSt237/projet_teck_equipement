import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeHeaderMatcher, resolveColumnMapping } from "./equipment-row.mapper";
import { readSpreadsheet } from "./spreadsheet.reader";

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, "../../../tests/fixtures", name));
const csv = (text: string) => Buffer.from(text, "utf8");
const detect = { detectHeaderRow: true, isKnownHeader: makeHeaderMatcher() };

describe("lecture d'un fichier d'inventaire CSV", () => {
  it("détecte l'en-tête en ligne 5 sous un titre et des lignes vides", async () => {
    const sheet = await readSpreadsheet(fixture("inventaire-exemple.csv"), "inventaire-exemple.csv", detect);
    const mapping = resolveColumnMapping(sheet.headers);
    expect(sheet.headerRow).toBe(5);
    expect(sheet.headers[0]).toBe("IDENTIFIANT");
    expect(mapping.category).toBe("CATEGORIE");
    expect(mapping.quantity).toBe("QUANTITE");
    expect(mapping.condition).toBe("ETAT");
  });

  it("garde les numéros de ligne du fichier, même avec une cellule multi-ligne", async () => {
    const sheet = await readSpreadsheet(fixture("inventaire-exemple.csv"), "inventaire-exemple.csv", detect);
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([6, 7, 8, 10]);
  });

  it("ignore et compte les lignes vides ou réduites à « () », et s'arrête à la liste de valeurs", async () => {
    const sheet = await readSpreadsheet(fixture("inventaire-exemple.csv"), "inventaire-exemple.csv", detect);
    // ligne 9 (vide) et lignes 11 à 13 (« () ») ; la liste de valeurs (ligne 14 et suivantes) n'est pas lue
    expect(sheet.ignoredRowCount).toBe(4);
    expect(sheet.rows.some((r) => JSON.stringify(r.values).includes("AGRAFEUSE"))).toBe(false);
  });

  it("l'arrêt à « LISTE DES VALEURS » ignore la casse", async () => {
    const sheet = await readSpreadsheet(csv("Nom;Marque\nA;X\nListe Des Valeurs du tableau;\nB;Y\n"), "t.csv", detect);
    expect(sheet.rows.map((r) => r.values.Nom)).toEqual(["A"]);
  });

  it("un fichier dont l'en-tête est en ligne 1 est lu normalement", async () => {
    const sheet = await readSpreadsheet(fixture("import-simple.csv"), "import-simple.csv", detect);
    expect(sheet.headerRow).toBe(1);
    expect(sheet.rows).toHaveLength(3);
    expect(sheet.ignoredRowCount).toBe(0);
  });

  it("sans colonne reconnue, la première ligne non vide sert d'en-tête", async () => {
    const sheet = await readSpreadsheet(csv(";;\nxx;yy\n1;2\n"), "t.csv", detect);
    expect(sheet.headerRow).toBe(2);
    expect(sheet.headers).toEqual(["xx", "yy"]);
  });

  it("le mapping personnalisé compte pour repérer l'en-tête", async () => {
    const matcher = makeHeaderMatcher({ "Réf interne": "serialNumber", Désignation: "name" });
    const sheet = await readSpreadsheet(csv("Titre;;\nRéf interne;Désignation\nA1;Chaise\n"), "t.csv", {
      detectHeaderRow: true,
      isKnownHeader: matcher,
    });
    expect(sheet.headerRow).toBe(2);
  });

  it("le séparateur se déduit des premières lignes : un titre sans « ; » ne fait pas choisir la virgule", async () => {
    const sheet = await readSpreadsheet(csv("TITRE SANS SEPARATEUR\n\nNom;Marque\nChaise;X\n"), "t.csv", detect);
    expect(sheet.headerRow).toBe(3);
    expect(sheet.headers).toEqual(["Nom", "Marque"]);
  });

  it("sans option, la ligne 1 reste l'en-tête", async () => {
    const sheet = await readSpreadsheet(fixture("inventaire-exemple.csv"), "inventaire-exemple.csv");
    expect(sheet.headerRow).toBe(1);
    expect(sheet.ignoredRowCount).toBe(0);
  });
});

describe("lecture d'un fichier Excel (.xlsx)", () => {
  async function buildWorkbook() {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Inventaire");
    ws.addRow(["INVENTAIRE MATERIEL DU SITE EXEMPLE"]);
    ws.addRow([]);
    ws.addRow(["IDENTIFIANT", "CATEGORIE", "MARQUE", "QUANTITE", "MONTANT"]);
    ws.addRow(["Mob-Cha-002", "CHAISE", null, 3, "19.500 F"]);
    ws.addRow([null, "()", null, null, null]);
    ws.addRow(["LISTE DES VALEURS DU TABLEAU"]);
    ws.addRow(["IGNORE", "CECI", "AUSSI"]);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  it("détecte l'en-tête sous un titre, ignore les lignes parasites et s'arrête au marqueur", async () => {
    const sheet = await readSpreadsheet(await buildWorkbook(), "inventaire.xlsx", detect);
    expect(sheet.headerRow).toBe(3);
    expect(sheet.rows).toHaveLength(1);
    expect(sheet.rows[0]?.rowNumber).toBe(4);
    expect(sheet.rows[0]?.values.QUANTITE).toBe(3);
    expect(sheet.ignoredRowCount).toBe(1);
  });
});
