import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok } from "../../shared/response";
import { validate } from "../../shared/validate";
import type { ImportExportService } from "./import-export.service";
import { spreadsheetUpload } from "./spreadsheet-upload";

const exportQuery = z.object({
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
  status: z.enum(["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED", "A_COMPLETER"]).optional(),
  categoryId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  search: z.string().trim().optional(),
  // Période d'ajout au parc (jours UTC, bornes incluses), comme la liste : le fichier exporté respecte les filtres appliqués.
  createdFrom: z.iso.date({ error: "Date invalide (AAAA-MM-JJ attendu)" }).optional(),
  createdTo: z.iso.date({ error: "Date invalide (AAAA-MM-JJ attendu)" }).optional(),
}).refine((v) => !v.createdFrom || !v.createdTo || v.createdTo >= v.createdFrom, {
  path: ["createdTo"],
  message: "La date de fin doit être le même jour ou après la date de début",
});

/**
 * Doit être monté AVANT le routeur d'équipement : « /equipments/export » ne doit pas être lu comme
 * « /equipments/:id ».
 */
export function createImportExportRouter(service: ImportExportService, authenticate: RequestHandler) {
  const router = Router();

  router.post("/equipments/import/preview", authenticate, authorize("equipment:import"), spreadsheetUpload(), async (req, res) => {
    const { buffer, filename, mapping } = req.spreadsheet!;
    ok(res, await service.preview({ buffer, filename }, mapping));
  });

  router.post("/equipments/import", authenticate, authorize("equipment:import"), spreadsheetUpload(), async (req, res) => {
    const { buffer, filename, mapping } = req.spreadsheet!;
    ok(res, await service.importEquipment({ buffer, filename }, mapping, actorOf(req)), 201);
  });

  router.post("/categories/import", authenticate, authorize("category:write"), spreadsheetUpload(), async (req, res) => {
    const { buffer, filename } = req.spreadsheet!;
    ok(res, await service.importCategories({ buffer, filename }, actorOf(req)), 201);
  });

  router.get("/equipments/export", authenticate, authorize("equipment:export"), validate({ query: exportQuery }), async (req, res) => {
    const { format, ...filters } = req.query as unknown as z.infer<typeof exportQuery>;
    const file = await service.exportEquipment(filters, format);
    res
      .status(200)
      .setHeader("Content-Type", file.contentType)
      .setHeader("Content-Disposition", `attachment; filename="${file.filename}"`)
      .setHeader("X-Total-Count", String(file.count))
      .send(file.buffer);
  });

  return router;
}
