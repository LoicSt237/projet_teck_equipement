import type { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import type { Db } from "../../db/client";
import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import type { AssignmentsService } from "../assignments";
import type { AuditRecorder } from "../audit";
import { categoryKey, type EquipmentService } from "../equipment";
import type { UsersService } from "../users";
import {
  buildEquipmentDrafts,
  makeHeaderMatcher,
  normalizeHeader,
  resolveColumnMapping,
  resolveNotesHeaders,
  type CustomMapping,
  type EquipmentDraft,
  type RowError,
} from "./equipment-row.mapper";
import { readSpreadsheet } from "./spreadsheet.reader";

export interface ImportExportDeps {
  db: Db;
  equipment: Pick<EquipmentService, "importPort" | "listForExport">;
  users: Pick<UsersService, "matchActiveByName">;
  assignments: Pick<AssignmentsService, "assignNewEquipment" | "currentAssignees">;
  audit: AuditRecorder;
}

export interface UploadedFile {
  buffer: Buffer;
  filename: string;
}

const TMP_PREFIX = "TMP-";
const IMPORT_TRANSACTION_TIMEOUT_MS = 60_000;

export function createImportExportService({ db, equipment, users, assignments, audit }: ImportExportDeps) {
  // ------------------------------------------------------------------------------------------------ lecture commune
  async function parseInventory(file: UploadedFile, customMapping: CustomMapping) {
    const sheet = await readSpreadsheet(file.buffer, file.filename, {
      detectHeaderRow: true,
      isKnownHeader: makeHeaderMatcher(customMapping),
    }).catch(() => {
      throw new AppError("INVALID_FILE", 400, "Le fichier est illisible ou corrompu");
    });
    const mapping = resolveColumnMapping(sheet.headers, customMapping);
    const notesHeaders = resolveNotesHeaders(sheet.headers, customMapping);
    const { drafts, errors } = buildEquipmentDrafts(sheet.rows, mapping, notesHeaders);

    // Un numéro de série saisi qui existe déjà en base est une erreur réelle (les TMP-... sont générés, donc libres).
    const real = drafts.filter((d) => !d.serialNumber.startsWith(TMP_PREFIX));
    if (real.length) {
      const taken = await equipment.importPort.existingSerials(real.map((d) => d.serialNumber));
      for (const d of real) {
        if (taken.has(d.serialNumber)) {
          errors.push({ row: d.sourceRow, message: `Numéro de série « ${d.serialNumber} » déjà présent en base` });
        }
      }
    }
    errors.sort((a, b) => a.row - b.row);

    const mappedHeaders = new Set(Object.values(mapping));
    for (const h of notesHeaders) mappedHeaders.add(h);
    return {
      sheet,
      mapping,
      drafts,
      errors,
      unmappedHeaders: sheet.headers.filter((h) => !mappedHeaders.has(h)),
    };
  }

  /** Associe chaque nom de bénéficiaire du fichier à un utilisateur unique, ou explique pourquoi pas. */
  async function resolveAssignees(drafts: EquipmentDraft[]) {
    const names = [...new Set(drafts.map((d) => d.assigneeName).filter((n): n is string => Boolean(n)))];
    const resolved = new Map<string, { userId: string } | { reason: string }>();
    for (const name of names) {
      const matches = await users.matchActiveByName(name);
      if (matches.length === 1) resolved.set(name, { userId: matches[0]!.id });
      else if (matches.length === 0) resolved.set(name, { reason: "Aucun utilisateur actif ne porte ce nom" });
      else resolved.set(name, { reason: `Nom ambigu : ${matches.length} utilisateurs correspondent` });
    }
    return resolved;
  }

  const summarizeDraft = (d: EquipmentDraft) => ({
    row: d.sourceRow,
    name: d.name,
    serialNumber: d.serialNumber.startsWith(TMP_PREFIX) ? null : d.serialNumber,
    status: d.status,
    condition: d.condition,
    category: d.categoryName,
    supplier: d.supplierName,
    brand: d.brand,
    model: d.model,
    barcode: d.barcode,
    location: d.location,
    purchaseDate: d.purchaseDate,
    purchasePrice: d.purchasePrice,
    commissionedAt: d.commissionedAt,
    decommissionedAt: d.decommissionedAt,
    assigneeName: d.assigneeName,
  });

  const service = {
    // ======================================================================================== Aperçu (sans effet)
    async preview(file: UploadedFile, customMapping: CustomMapping = {}) {
      const { sheet, mapping, drafts, errors, unmappedHeaders } = await parseInventory(file, customMapping);
      return {
        headerRow: sheet.headerRow,
        headers: sheet.headers,
        mapping,
        unmappedHeaders,
        ignoredRowCount: sheet.ignoredRowCount,
        rowCount: sheet.rows.length,
        errors,
        willCreate: drafts.length,
        willBeIncomplete: drafts.filter((d) => d.status === "A_COMPLETER").length,
        sample: drafts.slice(0, 20).map(summarizeDraft),
      };
    },

    // ======================================================================================== Import tout ou rien
    async importEquipment(file: UploadedFile, customMapping: CustomMapping, actor: AuthUser) {
      const { sheet, drafts, errors } = await parseInventory(file, customMapping);
      if (errors.length) {
        throw new AppError("IMPORT_REJECTED", 400, "Import refusé : le fichier contient des erreurs, rien n'a été enregistré", {
          errors,
        });
      }
      if (drafts.length === 0) {
        throw new AppError("IMPORT_EMPTY", 400, "Aucun équipement à importer dans ce fichier");
      }

      const assignees = await resolveAssignees(drafts);

      const result = await db.$transaction(
        async (tx) => {
          const categoryIds = new Map<string, string>();
          for (const name of new Set(drafts.map((d) => d.categoryName))) {
            categoryIds.set(name, await equipment.importPort.ensureCategory(name, tx));
          }
          const supplierIds = new Map<string, string>();
          for (const name of new Set(drafts.map((d) => d.supplierName).filter((n): n is string => Boolean(n)))) {
            supplierIds.set(name, await equipment.importPort.ensureSupplier(name, tx));
          }

          const rows: Prisma.EquipmentCreateManyInput[] = drafts.map((d) => ({
            name: d.name,
            serialNumber: d.serialNumber,
            categoryId: categoryIds.get(d.categoryName)!,
            supplierId: d.supplierName ? supplierIds.get(d.supplierName) : null,
            brand: d.brand,
            model: d.model,
            barcode: d.barcode,
            location: d.location,
            purchaseDate: d.purchaseDate,
            purchasePrice: d.purchasePrice,
            warrantyEndDate: d.warrantyEndDate,
            notes: d.notes,
            status: d.status,
            condition: d.condition,
            commissionedAt: d.commissionedAt,
            decommissionedAt: d.decommissionedAt,
          }));
          const idBySerial = await equipment.importPort.createMany(rows, tx);

          // Affectation automatique des lignes dont le bénéficiaire est un utilisateur unique.
          const toAssign: { equipmentId: string; userId: string }[] = [];
          const unassigned = new Map<string, { row: number; assigneeName: string; reason: string; equipmentCount: number }>();
          for (const d of drafts) {
            if (!d.assigneeName) continue;
            const match = assignees.get(d.assigneeName)!;
            if ("userId" in match) {
              toAssign.push({ equipmentId: idBySerial.get(d.serialNumber)!, userId: match.userId });
            } else {
              const key = `${d.sourceRow}`;
              const current = unassigned.get(key);
              if (current) current.equipmentCount += 1;
              else unassigned.set(key, { row: d.sourceRow, assigneeName: d.assigneeName, reason: match.reason, equipmentCount: 1 });
            }
          }
          const assigned = await assignments.assignNewEquipment(toAssign, actor, tx);
          return { assigned, unassigned: [...unassigned.values()] };
        },
        { timeout: IMPORT_TRANSACTION_TIMEOUT_MS, maxWait: 10_000 },
      );

      await audit.record({
        action: "EQUIPMENT_IMPORTED",
        module: "import-export",
        entity: "Equipment",
        actorId: actor.id,
        metadata: { created: drafts.length, assigned: result.assigned, file: file.filename },
      });
      if (result.assigned > 0) {
        await audit.record({
          action: "ASSIGNMENTS_CREATED",
          module: "import-export",
          entity: "Assignment",
          actorId: actor.id,
          metadata: { count: result.assigned, source: "import" },
        });
      }

      return {
        created: drafts.length,
        ignoredRows: sheet.ignoredRowCount,
        headerRow: sheet.headerRow,
        assigned: result.assigned,
        unassigned: result.unassigned,
      };
    },

    // ======================================================================================== Import de catégories
    /** Fichier à deux colonnes (nom, description) : une ligne invalide refuse l'import entier. */
    async importCategories(file: UploadedFile, actor: AuthUser) {
      const sheet = await readSpreadsheet(file.buffer, file.filename).catch(() => {
        throw new AppError("INVALID_FILE", 400, "Le fichier est illisible ou corrompu");
      });
      const find = (aliases: string[]) => sheet.headers.find((h) => aliases.includes(normalizeHeader(h)));
      const nameHeader = find(["NOM", "NAME", "CATEGORIE", "CATEGORY", "LIBELLE"]);
      const descriptionHeader = find(["DESCRIPTION", "DESC"]);
      if (!nameHeader) {
        throw new AppError("IMPORT_REJECTED", 400, "Colonne du nom de catégorie introuvable (NOM, NAME ou CATEGORIE)", {
          errors: [{ row: sheet.headerRow, message: "Colonne « nom » introuvable" }],
        });
      }

      const errors: RowError[] = [];
      const seen = new Map<string, number>();
      const candidates: { name: string; nameKey: string; description: string | null; row: number }[] = [];
      let duplicatesInFile = 0;

      for (const { rowNumber, values } of sheet.rows) {
        const rawName = values[nameHeader];
        const name = rawName === null || rawName === undefined ? "" : String(rawName).trim();
        if (!name) {
          errors.push({ row: rowNumber, message: "Nom de catégorie manquant" });
          continue;
        }
        if (name.length < 2 || name.length > 100) {
          errors.push({ row: rowNumber, message: "Le nom doit contenir entre 2 et 100 caractères" });
          continue;
        }
        const rawDescription = descriptionHeader ? values[descriptionHeader] : null;
        const description = rawDescription === null || rawDescription === undefined ? null : String(rawDescription).trim() || null;
        if (description && description.length > 500) {
          errors.push({ row: rowNumber, message: "La description dépasse 500 caractères" });
          continue;
        }
        const nameKey = categoryKey(name);
        if (seen.has(nameKey)) {
          duplicatesInFile += 1; // doublon dans le fichier : compté, pas une erreur
          continue;
        }
        seen.set(nameKey, rowNumber);
        candidates.push({ name, nameKey, description, row: rowNumber });
      }

      if (errors.length) {
        throw new AppError("IMPORT_REJECTED", 400, "Import refusé : le fichier contient des erreurs, rien n'a été enregistré", { errors });
      }

      const existing = await equipment.importPort.existingCategoryKeys(candidates.map((c) => c.nameKey));
      const toCreate = candidates.filter((c) => !existing.has(c.nameKey));
      if (toCreate.length) {
        await db.$transaction((tx) =>
          equipment.importPort.createCategories(
            toCreate.map(({ name, nameKey, description }) => ({ name, nameKey, description })),
            tx,
          ),
        );
      }

      await audit.record({
        action: "CATEGORIES_IMPORTED",
        module: "import-export",
        entity: "Category",
        actorId: actor.id,
        metadata: { created: toCreate.length, existing: candidates.length - toCreate.length, duplicatesInFile },
      });

      return {
        created: toCreate.length,
        existing: candidates.length - toCreate.length,
        duplicatesInFile,
        errors: [] as RowError[],
        createdNames: toCreate.map((c) => c.name),
      };
    },

    // ======================================================================================== Exportation
    async exportEquipment(
      filters: { status?: string; categoryId?: string; supplierId?: string; search?: string; createdFrom?: string; createdTo?: string },
      format: "xlsx" | "csv",
    ) {
      const items = await equipment.listForExport(filters as never);
      const holders = await assignments.currentAssignees(items.map((e) => e.id));

      const columns = [
        "N° d'inventaire", "Nom", "Numéro de série", "Code-barres", "Catégorie", "Fournisseur", "Marque", "Modèle", "Statut", "État",
        "Emplacement", "Date d'achat", "Prix d'achat", "Fin de garantie", "Mise en service", "Mise hors service",
        "Notes", "Type de bénéficiaire", "Bénéficiaire actuel",
      ];
      const day = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
      const rows = items.map((e) => {
        const holder = holders.get(e.id);
        return [
          e.inventoryNumber, e.name, e.serialNumber, e.barcode ?? "", e.category.name, e.supplier?.name ?? "", e.brand ?? "", e.model ?? "",
          e.status, e.condition, e.location ?? "", day(e.purchaseDate), e.purchasePrice ?? "", day(e.warrantyEndDate),
          day(e.commissionedAt), day(e.decommissionedAt), e.notes ?? "", holder?.type ?? "", holder?.name ?? "",
        ];
      });

      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "csv") {
        // Séparateur « ; » et BOM UTF-8 : s'ouvre correctement dans Excel en français.
        const cell = (v: unknown) => {
          const text = String(v ?? "");
          return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        const csv = "﻿" + [columns, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
        return { filename: `equipements-${stamp}.csv`, contentType: "text/csv; charset=utf-8", buffer: Buffer.from(csv, "utf8"), count: items.length };
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Équipements");
      sheet.addRow(columns).font = { bold: true };
      rows.forEach((r) => sheet.addRow(r));
      sheet.columns.forEach((c) => (c.width = 20));
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      return {
        filename: `equipements-${stamp}.xlsx`,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer,
        count: items.length,
      };
    },
  };

  return service;
}

export type ImportExportService = ReturnType<typeof createImportExportService>;
