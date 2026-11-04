import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "../errors";
import { detectImage, MAX_IMAGE_BYTES, type DetectedImage } from "./image-signature";

declare module "express-serve-static-core" {
  interface Request {
    image?: DetectedImage & { buffer: Buffer };
  }
}

/**
 * Reçoit une image dans le champ multipart `field`, borne sa taille et vérifie son contenu réel
 * (signature binaire) : le type annoncé par le client est ignoré. Renseigne `req.image`.
 */
export function imageUpload(field = "file"): RequestHandler {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }).single(field);
  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return next(new AppError("FILE_TOO_LARGE", 413, `Image trop volumineuse (${MAX_IMAGE_BYTES / (1024 * 1024)} Mo maximum)`));
        }
        return next(AppError.badRequest("Téléversement invalide"));
      }
      if (error) return next(error);
      if (!req.file) {
        return next(AppError.badRequest("Aucun fichier reçu", [{ field, message: "Fichier requis" }]));
      }
      const detected = detectImage(req.file.buffer);
      if (!detected) {
        return next(new AppError("INVALID_IMAGE", 400, "Le fichier n'est pas une image valide (JPEG, PNG, WebP ou GIF)"));
      }
      req.image = { ...detected, buffer: req.file.buffer };
      next();
    });
  };
}
