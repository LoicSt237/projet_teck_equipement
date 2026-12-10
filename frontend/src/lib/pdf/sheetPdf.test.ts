import { describe, expect, it, vi } from "vitest";
import type { Assignment, Equipment } from "../../data/types";
import assignedFixture from "../../test/fixtures/api/equipment-assigned.json";
import freeFixture from "../../test/fixtures/api/equipment-free.json";
import historyFixture from "../../test/fixtures/api/assignments-of-assigned.json";
import { buildSheetsPdf, sheetFilename, toPdfText, type SheetData } from "./sheetPdf";

vi.setConfig({ testTimeout: 60_000 });

const assigned = assignedFixture.data as Equipment;
const free = freeFixture.data as Equipment;
const history = historyFixture.data as Assignment[];
const NOW = new Date("2026-11-16T09:00:00.000Z");
const options = { origin: "https://parc.exemple.cm", author: "Awa Diallo", now: NOW, compress: false };

const read = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result as ArrayBuffer).toString("latin1"));
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });

/** Textes dessinés dans le PDF non compressé, dans l'ordre : chaque opérateur « (…) Tj ». */
function texts(pdf: string): string[] {
  return [...pdf.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((m) => m[1]!.replace(/\\([()\\])/g, "$1"));
}
const pageCount = (pdf: string) => (pdf.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
const sheet = (equipment: Equipment, rows: Assignment[] = []): SheetData => ({ equipment, history: rows });

describe("fiche PDF d'un équipement", () => {
  it("équipement affecté : toutes les rubriques, le détenteur et l'historique, sur une page A4", async () => {
    const pdf = await read(await buildSheetsPdf([sheet(assigned, history)], options));
    const t = texts(pdf);
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pageCount(pdf)).toBe(1);
    for (const expected of [assigned.inventoryNumber, assigned.name, assigned.serialNumber, assigned.category.name, "Identification", "État et localisation", "Achat et garantie", "Détenteur actuel", "Historique des affectations", "Début", "Bénéficiaire"]) {
      expect(t.some((x) => x.includes(expected)), expected).toBe(true);
    }
    expect(t.some((x) => x.includes(history[0]!.assigneeName!))).toBe(true);
    expect(t.some((x) => /Édité le .* par Awa Diallo/.test(x))).toBe(true);
    expect(t.some((x) => x === "Page 1 sur 1")).toBe(true);
  });

  it("le prix d'achat est écrit en FCFA, sans caractère exotique (espaces fines remplacées)", async () => {
    const priced = { ...free, purchasePrice: 1_250_000 };
    const t = texts(await read(await buildSheetsPdf([sheet(priced)], options)));
    expect(t).toContain("1 250 000 FCFA");
  });

  it("équipement sans prix, garantie ni notes : « Non renseigné », aucune valeur technique affichée", async () => {
    const bare: Equipment = { ...free, purchasePrice: null, purchaseDate: null, warrantyEndDate: null, notes: null, brand: null, model: null, barcode: null, location: null, commissionedAt: null, supplier: null, imageUrl: null };
    const pdf = await read(await buildSheetsPdf([sheet(bare)], options));
    const t = texts(pdf);
    expect(t.filter((x) => x === "Non renseigné").length).toBeGreaterThanOrEqual(8);
    expect(t.some((x) => /undefined|null|NaN|\[object/.test(x))).toBe(false);
    expect(t).not.toContain("Notes");
    expect(t).toContain("Personne (non affecté)");
    expect(t).toContain("Aucune affectation enregistrée.");
    expect(pageCount(pdf)).toBe(1);
  });

  it("notes très longues et mot sans espace : renvoyés à la ligne, rien de perdu, pas de dépassement de page", async () => {
    const unbroken = "REF".concat("X".repeat(197));
    const notes = `${"Remplacement du ventilateur prévu après réception de la pièce. ".repeat(40)} ${unbroken}`;
    const pdf = await read(await buildSheetsPdf([sheet({ ...assigned, notes, name: `${"Serveur de stockage ".repeat(8)}${unbroken}` })], options));
    const t = texts(pdf);
    // Le mot de 200 caractères est coupé en plusieurs lignes mais complet.
    expect(t.join("").includes(unbroken)).toBe(true);
    // La plus longue ligne reste raisonnable (aucun texte de plusieurs centaines de caractères sur une seule ligne).
    expect(Math.max(...t.map((x) => x.length))).toBeLessThan(140);
    expect(pageCount(pdf)).toBeGreaterThanOrEqual(1);
    expect(pageCount(pdf)).toBeLessThanOrEqual(4);
  });

  it("historique de 60 lignes : plusieurs pages, en-tête du tableau répété, pagination de la fiche", async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...history[0]!, id: `h${i}`, assigneeName: `Bénéficiaire ${i + 1}`, status: i === 0 ? ("ACTIVE" as const) : ("RETURNED" as const), endedAt: i === 0 ? null : history[0]!.assignedAt }));
    const pdf = await read(await buildSheetsPdf([sheet(assigned, many)], options));
    const t = texts(pdf);
    const pages = pageCount(pdf);
    expect(pages).toBeGreaterThanOrEqual(2);
    expect(t.filter((x) => /^Bénéficiaire \d+ \(/.test(x)).length).toBeGreaterThanOrEqual(60);
    // L'en-tête « Début » figure sur chaque page qui porte des lignes d'historique (au moins la 1re et la dernière).
    expect(t.filter((x) => x === "Début").length).toBeGreaterThanOrEqual(2);
    expect(t).toContain(`Page ${pages} sur ${pages}`);
    expect(t.some((x) => x.includes("Historique des affectations") && x.includes(assigned.inventoryNumber))).toBe(true);
  });

  it("plusieurs fiches : un seul fichier, chaque équipement sur ses propres pages, progression signalée", async () => {
    const items = Array.from({ length: 12 }, (_, i) => sheet({ ...free, id: `e${i}`, name: `Équipement ${i}`, inventoryNumber: `INV-${String(100 + i).padStart(4, "0")}` }));
    const progress = vi.fn();
    const pdf = await read(await buildSheetsPdf(items, { ...options, onProgress: progress }));
    expect(pageCount(pdf)).toBe(12);
    const t = texts(pdf);
    for (const item of items) expect(t.some((x) => x.includes(item.equipment.inventoryNumber))).toBe(true);
    expect(progress).toHaveBeenCalledTimes(12);
    expect(progress).toHaveBeenLastCalledWith(12, 12);
    // Chaque fiche numérote ses propres pages.
    expect(t.filter((x) => x === "Page 1 sur 1")).toHaveLength(12);
  });

  it("annulation : aucun fichier n'est produit", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(buildSheetsPdf([sheet(assigned)], { ...options, signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("annulation en cours de route : s'arrête entre deux fiches", async () => {
    const controller = new AbortController();
    const items = Array.from({ length: 5 }, (_, i) => sheet({ ...free, id: `e${i}`, inventoryNumber: `INV-${i + 1}` }));
    const onProgress = vi.fn((done: number) => done === 2 && controller.abort());
    await expect(buildSheetsPdf(items, { ...options, signal: controller.signal, onProgress })).rejects.toMatchObject({ name: "AbortError" });
    expect(onProgress).toHaveBeenCalledTimes(2);
  });

  it("aucune fiche : refus explicite", async () => {
    await expect(buildSheetsPdf([], options)).rejects.toThrow();
  });
});

describe("texte et nom de fichier", () => {
  it("espaces insécables et fines remplacés, retours à la ligne aplatis, caractères non dessinables remplacés par « ? »", () => {
    expect(toPdfText("1 250 000")).toBe("1 250 000");
    expect(toPdfText("a\nb\tc")).toBe("a b c");
    expect(toPdfText("Café « œil » — ok")).toBe("Café « œil » — ok");
    expect(toPdfText("Alerte 🔥")).toBe("Alerte ?");
  });

  it("nom de fichier : numéro d'inventaire pour une fiche, nombre et date pour un lot", () => {
    expect(sheetFilename([sheet(assigned)], NOW)).toBe(`fiche-${assigned.inventoryNumber}.pdf`);
    expect(sheetFilename([sheet(assigned), sheet(free)], NOW)).toBe("fiches-equipements-2-2026-11-16.pdf");
  });
});
