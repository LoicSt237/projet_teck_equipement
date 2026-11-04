import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ZodError } from "zod";

export type ErrorDetails = unknown;

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
    public readonly details?: ErrorDetails,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest(message: string, details?: ErrorDetails) {
    return new AppError("VALIDATION_ERROR", 400, message, details);
  }
  static unauthorized(code = "UNAUTHORIZED", message = "Authentification requise") {
    return new AppError(code, 401, message);
  }
  static forbidden(message = "Accès refusé") {
    return new AppError("FORBIDDEN", 403, message);
  }
  static notFound(code: string, message: string) {
    return new AppError(code, 404, message);
  }
  static conflict(code: string, message: string, details?: ErrorDetails) {
    return new AppError(code, 409, message, details);
  }
}

export interface Logger {
  error: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
}

export const consoleLogger: Logger = {
  error: (...a) => console.error(...a),
  warn: (...a) => console.warn(...a),
  info: (...a) => console.info(...a),
};

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError("ROUTE_NOT_FOUND", 404, "Route introuvable"));
};

export function createErrorHandler(logger: Logger = consoleLogger): ErrorRequestHandler {
  // Express identifie un gestionnaire d'erreurs à ses 4 paramètres.
  return (err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        success: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
      return;
    }
    const { status, type } = err as { status?: number; type?: string };
    if (status === 400 && type === "entity.parse.failed") {
      res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Corps JSON invalide" } });
      return;
    }
    if (status === 413) {
      res.status(413).json({ success: false, error: { code: "PAYLOAD_TOO_LARGE", message: "Requête trop volumineuse" } });
      return;
    }
    logger.error("Erreur inattendue", err);
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Erreur interne du serveur" } });
  };
}

export function formatZodIssues(error: ZodError) {
  return error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
}
