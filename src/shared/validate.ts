import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError, formatZodIssues } from "./errors";

interface Schemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/** Valide body/params/query avant tout traitement métier et remplace les valeurs par leur version parsée. */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    const issues: { field: string; message: string }[] = [];
    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(part === "body" ? (req.body ?? {}) : req[part]);
      if (!result.success) {
        issues.push(
          ...formatZodIssues(result.error).map((i) => ({ ...i, field: i.field ? `${part}.${i.field}` : part })),
        );
      } else if (part === "query") {
        // En Express 5, req.query est un accesseur : on le redéfinit.
        Object.defineProperty(req, "query", { value: result.data, configurable: true, enumerable: true });
      } else {
        (req as unknown as Record<string, unknown>)[part] = result.data;
      }
    }
    if (issues.length) return next(AppError.badRequest("Données invalides", issues));
    next();
  };
}
