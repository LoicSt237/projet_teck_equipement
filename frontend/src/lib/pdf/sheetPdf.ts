import type { jsPDF } from "jspdf";
import { buildQrMatrix } from "../../components/QrCode";
import { ASSIGNEE_TYPE_SINGULAR, ASSIGNMENT_STATUS_LABELS, EQUIPMENT_CONDITION_LABELS, RETURN_CONDITION_LABELS, STATUS_LABELS } from "../../data/labels";
import type { Assignment, Equipment } from "../../data/types";
import { formatDate, formatFcfa } from "../format";
import { equipmentQrUrl } from "../qr";

/** Une fiche à produire : l'équipement, son historique d'affectations (le plus récent d'abord) et le contexte d'édition. */
export interface SheetData {
  equipment: Equipment;
  history: Assignment[];
}

export interface SheetOptions {
  /** Origine du site, pour le QR code (« https://parc.exemple.cm »). */
  origin: string;
  /** Nom de la personne qui édite le document. */
  author: string;
  /** Date d'édition (fixée par l'appelant : documents reproductibles). */
  now: Date;
  /** Appelée après chaque fiche : (terminées, total). */
  onProgress?: (done: number, total: number) => void;
  /** Annulation : le PDF n'est pas produit. */
  signal?: AbortSignal;
  /** Compression du contenu (désactivée dans les tests pour relire le texte). */
  compress?: boolean;
}

const NOT_SET = "Non renseigné";
const PAGE = { width: 210, height: 297, margin: 15 };
const LABEL_X = PAGE.margin;
const VALUE_X = 68;
const VALUE_WIDTH = PAGE.width - PAGE.margin - VALUE_X;
const LINE = 5;
const BOTTOM = PAGE.height - 18;

/** Caractères que la police Helvetica intégrée sait dessiner (Windows-1252) ; le reste devient « ? ». Espaces insécables → espace. */
const SUPPORTED = /[^\x20-\x7E\xA1-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu;
const SPACES = new RegExp("[\\u00a0\\u202f\\u2009]", "g");
const BREAKS = /[\r\n\t]+/g;
export const toPdfText = (text: string): string => text.replace(SPACES, " ").replace(BREAKS, " ").replace(SUPPORTED, "?");

const day = (iso: string | null): string => (iso ? formatDate(iso) : NOT_SET);

/** Coupe un texte à la largeur donnée, y compris un mot sans espace plus long que la ligne (référence constructeur, URL). */
function wrap(doc: jsPDF, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const raw of doc.splitTextToSize(toPdfText(text), width) as string[]) {
    let rest = raw;
    while (rest && doc.getTextWidth(rest) > width) {
      let cut = rest.length - 1;
      while (cut > 1 && doc.getTextWidth(rest.slice(0, cut)) > width) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    lines.push(rest);
  }
  return lines;
}

interface Cursor {
  y: number;
  page: number;
}

/** Dessine une fiche à la suite du document (nouvelle page de départ) et renvoie le numéro de sa première page. */
async function drawSheet(doc: jsPDF, data: SheetData, firstOnDocument: boolean, options: SheetOptions): Promise<void> {
  const { equipment: e, history } = data;
  if (!firstOnDocument) doc.addPage();
  const cursor: Cursor = { y: PAGE.margin, page: doc.getNumberOfPages() };

  const newPage = (title?: string) => {
    doc.addPage();
    cursor.page = doc.getNumberOfPages();
    cursor.y = PAGE.margin;
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(110);
    // Nom tronqué : la suite d'une fiche ne doit jamais déborder de la page, même avec un nom démesuré.
    const name = e.name.length > 60 ? `${e.name.slice(0, 57)}…` : e.name;
    doc.text(toPdfText(`${e.inventoryNumber} · ${name}${title ? ` · ${title}` : ""}`), PAGE.margin, cursor.y);
    cursor.y += 8;
  };
  const ensure = (height: number, title?: string) => {
    if (cursor.y + height > BOTTOM) newPage(title);
  };

  // --- En-tête
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(110);
  doc.text("EquipCore", PAGE.margin, cursor.y);
  doc.setFont("helvetica", "normal");
  doc.text("Fiche d'équipement", PAGE.width - PAGE.margin, cursor.y, { align: "right" });
  doc.setDrawColor(200).line(PAGE.margin, cursor.y + 2, PAGE.width - PAGE.margin, cursor.y + 2);
  cursor.y += 12;

  // --- Identité et QR code (dessiné en vectoriel : rectangles pleins, net à toute taille)
  const qrSize = 32;
  const qrX = PAGE.width - PAGE.margin - qrSize;
  const matrix = await buildQrMatrix(equipmentQrUrl(options.origin, e.id));
  const module = qrSize / matrix.size;
  doc.setFillColor(0, 0, 0);
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (matrix.dark[row * matrix.size + col]) doc.rect(qrX + col * module, cursor.y - 4 + row * module, module + 0.02, module + 0.02, "F");
    }
  }
  doc.setFont("courier", "bold").setFontSize(20).setTextColor(0);
  doc.text(toPdfText(e.inventoryNumber), PAGE.margin, cursor.y + 6);
  doc.setFont("helvetica", "bold").setFontSize(15);
  const nameLines = wrap(doc, e.name, qrX - PAGE.margin - 6);
  nameLines.forEach((line, i) => doc.text(line, PAGE.margin, cursor.y + 15 + i * 7));
  const identityBottom = Math.max(cursor.y - 4 + qrSize, cursor.y + 15 + nameLines.length * 7);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(110);
  doc.text(toPdfText(`${STATUS_LABELS[e.status]} · ${EQUIPMENT_CONDITION_LABELS[e.condition]}`), PAGE.margin, identityBottom + 2);
  cursor.y = identityBottom + 12;

  // --- Rubriques
  const section = (title: string) => {
    ensure(18, title);
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(0);
    doc.text(toPdfText(title), PAGE.margin, cursor.y);
    doc.setDrawColor(220).line(PAGE.margin, cursor.y + 1.5, PAGE.width - PAGE.margin, cursor.y + 1.5);
    cursor.y += 7;
  };
  const row = (label: string, value: string | null | undefined, title: string) => {
    const lines = wrap(doc.setFont("helvetica", "normal").setFontSize(10), value && value.trim() !== "" ? value : NOT_SET, VALUE_WIDTH);
    ensure(lines.length * LINE + 1, title);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(110);
    doc.text(toPdfText(label), LABEL_X, cursor.y);
    doc.setFontSize(10).setTextColor(value && value.trim() !== "" ? 0 : 130);
    lines.forEach((line, i) => doc.text(line, VALUE_X, cursor.y + i * LINE));
    cursor.y += lines.length * LINE + 1.5;
  };

  const warrantyExpired = e.warrantyEndDate !== null && Date.parse(e.warrantyEndDate) < options.now.getTime();
  const active = history.find((a) => a.status === "ACTIVE");

  section("Identification");
  row("Numéro d'inventaire", e.inventoryNumber, "Identification");
  row("Numéro de série", e.serialNumber, "Identification");
  row("Code-barres", e.barcode, "Identification");
  row("Catégorie", e.category.name, "Identification");
  row("Marque", e.brand, "Identification");
  row("Modèle", e.model, "Identification");
  row("Fournisseur", e.supplier?.name, "Identification");
  cursor.y += 3;

  section("État et localisation");
  row("Statut", STATUS_LABELS[e.status], "État et localisation");
  row("État", EQUIPMENT_CONDITION_LABELS[e.condition], "État et localisation");
  row("Localisation", e.location, "État et localisation");
  row("Mise en service", e.commissionedAt ? day(e.commissionedAt) : null, "État et localisation");
  if (e.decommissionedAt) row("Mise hors service", day(e.decommissionedAt), "État et localisation");
  cursor.y += 3;

  section("Achat et garantie");
  row("Date d'achat", e.purchaseDate ? day(e.purchaseDate) : null, "Achat et garantie");
  row("Prix d'achat", e.purchasePrice !== null ? formatFcfa(e.purchasePrice) : null, "Achat et garantie");
  row("Fin de garantie", e.warrantyEndDate ? `${day(e.warrantyEndDate)}${warrantyExpired ? " (expirée)" : ""}` : null, "Achat et garantie");
  cursor.y += 3;

  section("Détenteur actuel");
  if (active) {
    row("Détenteur", `${active.assigneeName ?? "Bénéficiaire supprimé"} (${ASSIGNEE_TYPE_SINGULAR[active.assigneeType].toLowerCase()})`, "Détenteur actuel");
    row("Depuis le", day(active.assignedAt), "Détenteur actuel");
    row("Retour prévu", active.expectedReturnAt ? day(active.expectedReturnAt) : "Aucun retour prévu", "Détenteur actuel");
  } else {
    row("Détenteur", "Personne (non affecté)", "Détenteur actuel");
  }
  cursor.y += 3;

  if (e.notes && e.notes.trim() !== "") {
    section("Notes");
    row("Notes", e.notes, "Notes");
    cursor.y += 3;
  }

  // --- Historique : l'en-tête du tableau est répété à chaque page
  const columns = [
    { x: PAGE.margin, width: 32, title: "Début" },
    { x: PAGE.margin + 34, width: 32, title: "Fin" },
    { x: PAGE.margin + 68, width: 60, title: "Bénéficiaire" },
    { x: PAGE.margin + 130, width: 50, title: "Résultat" },
  ];
  const drawHistoryHeader = () => {
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(60);
    for (const c of columns) doc.text(c.title, c.x, cursor.y);
    doc.setDrawColor(200).line(PAGE.margin, cursor.y + 1.5, PAGE.width - PAGE.margin, cursor.y + 1.5);
    cursor.y += 6;
  };
  section("Historique des affectations");
  if (history.length === 0) {
    row("Historique", "Aucune affectation enregistrée.", "Historique des affectations");
  } else {
    drawHistoryHeader();
    for (const a of history) {
      doc.setFont("helvetica", "normal").setFontSize(9);
      const who = wrap(doc, `${a.assigneeName ?? "Bénéficiaire supprimé"} (${ASSIGNEE_TYPE_SINGULAR[a.assigneeType].toLowerCase()})`, columns[2]!.width);
      const result = wrap(doc, a.returnRecord ? `Retourné : ${RETURN_CONDITION_LABELS[a.returnRecord.condition]}` : ASSIGNMENT_STATUS_LABELS[a.status], columns[3]!.width);
      const height = Math.max(who.length, result.length) * 4.5 + 1.5;
      if (cursor.y + height > BOTTOM) {
        newPage("Historique des affectations");
        drawHistoryHeader();
      }
      doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(0);
      doc.text(toPdfText(formatDate(a.assignedAt)), columns[0]!.x, cursor.y);
      doc.text(toPdfText(a.endedAt ? formatDate(a.endedAt) : "En cours"), columns[1]!.x, cursor.y);
      who.forEach((line, i) => doc.text(line, columns[2]!.x, cursor.y + i * 4.5));
      result.forEach((line, i) => doc.text(line, columns[3]!.x, cursor.y + i * 4.5));
      cursor.y += height;
    }
  }
}

/**
 * Compose un PDF A4 : une fiche complète par équipement, chacune commençant sur une nouvelle page. La bibliothèque est chargée
 * à la demande ; rien n'est envoyé à un service extérieur. Annulable entre deux fiches (rend la main au navigateur à chaque fois).
 */
export async function buildSheetsPdf(items: SheetData[], options: SheetOptions): Promise<Blob> {
  if (items.length === 0) throw new Error("Aucune fiche à produire");
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: options.compress ?? true });
  doc.setProperties({ title: items.length === 1 ? `Fiche ${items[0]!.equipment.inventoryNumber}` : `${items.length} fiches d'équipements`, creator: "EquipCore" });

  const pageStarts: Array<{ first: number; last: number; data: SheetData }> = [];
  for (let i = 0; i < items.length; i++) {
    if (options.signal?.aborted) throw new DOMException("Génération annulée", "AbortError");
    const first = doc.getNumberOfPages() + (i === 0 ? 0 : 1);
    await drawSheet(doc, items[i]!, i === 0, options);
    pageStarts.push({ first, last: doc.getNumberOfPages(), data: items[i]! });
    options.onProgress?.(i + 1, items.length);
    // Rend la main au navigateur : la progression s'affiche et le bouton « Annuler » reste utilisable.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (options.signal?.aborted) throw new DOMException("Génération annulée", "AbortError");

  // Pied de page de chaque feuille : numéro d'inventaire, édition, pagination de LA fiche.
  const stamp = `Édité le ${formatDate(options.now.toISOString())} par ${options.author}`;
  for (const { first, last, data } of pageStarts) {
    for (let page = first; page <= last; page++) {
      doc.setPage(page);
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(130);
      doc.setDrawColor(220).line(PAGE.margin, PAGE.height - 14, PAGE.width - PAGE.margin, PAGE.height - 14);
      doc.text(toPdfText(`${data.equipment.inventoryNumber} · ${stamp}`), PAGE.margin, PAGE.height - 9);
      doc.text(`Page ${page - first + 1} sur ${last - first + 1}`, PAGE.width - PAGE.margin, PAGE.height - 9, { align: "right" });
    }
  }
  return doc.output("blob");
}

/** Nom du fichier : le numéro d'inventaire pour une fiche, sinon le nombre de fiches et la date. */
export function sheetFilename(items: SheetData[], now: Date): string {
  return items.length === 1 ? `fiche-${items[0]!.equipment.inventoryNumber}.pdf` : `fiches-equipements-${items.length}-${now.toISOString().slice(0, 10)}.pdf`;
}
