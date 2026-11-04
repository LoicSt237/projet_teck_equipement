import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "../../shared/errors";
import { customMappingSchema, type CustomMapping } from "./equipment-row.mapper";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

declare module "express-serve-static-core" {
  interface Request {
    spreadsheet?: { buffer: Buffer; filename: string; mapping: CustomMapping };
  }
}

const invalidFormat = () =>
  new AppError("INVALID_FILE_FORMAT", 400, "Format refusé : seuls les fichiers CSV (.csv) et Excel (.xlsx) sont acceptés");

/** Archive ZIP (un .xlsx en est une) : signature « PK\x03\x04 ». */
const isZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/** Un CSV est du texte : un octet nul ou une signature PDF/ZIP trahit un autre format renommé en .csv. */
const looksLikeText = (b: Buffer) => !b.subarray(0, 4096).includes(0) && !b.subarray(0, 5).toString("latin1").startsWith("%PDF") && !isZip(b);

/**
 * Reçoit un fichier d'inventaire (champ `file`, taille bornée) et un mapping facultatif (champ texte `mapping`,
 * JSON). Le format est vérifié par l'extension ET par le contenu : un PDF renommé en .csv est refusé.
 */
export function spreadsheetUpload(): RequestHandler {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMPORT_BYTES, files: 1 } }).single("file");
  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return next(new AppError("FILE_TOO_LARGE", 413, `Fichier trop volumineux (${MAX_IMPORT_BYTES / (1024 * 1024)} Mo maximum)`));
        }
        return next(AppError.badRequest("Téléversement invalide"));
      }
      if (error) return next(error);
      const file = req.file;
      if (!file) return next(AppError.badRequest("Aucun fichier reçu", [{ field: "file", message: "Fichier requis" }]));

      const name = file.originalname.toLowerCase();
      const isCsv = name.endsWith(".csv");
      const isXlsx = name.endsWith(".xlsx");
      if (!isCsv && !isXlsx) return next(invalidFormat());
      if (isXlsx && !isZip(file.buffer)) return next(invalidFormat());
      if (isCsv && !looksLikeText(file.buffer)) return next(invalidFormat());

      let mapping: CustomMapping = {};
      const rawMapping = (req.body as Record<string, unknown> | undefined)?.mapping;
      if (typeof rawMapping === "string" && rawMapping.trim()) {
        try {
          const parsed = customMappingSchema.safeParse(JSON.parse(rawMapping));
          if (!parsed.success) {
            return next(AppError.badRequest("Mapping de colonnes invalide", [{ field: "mapping", message: "Champs d'import inconnus" }]));
          }
          mapping = parsed.data;
        } catch {
          return next(AppError.badRequest("Mapping de colonnes invalide", [{ field: "mapping", message: "JSON invalide" }]));
        }
      }
      req.spreadsheet = { buffer: file.buffer, filename: file.originalname, mapping };
      next();
    });
  };
}
