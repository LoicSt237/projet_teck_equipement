import type { Logger } from "../../shared/errors";
import type { AuditEntryInput, AuditRepository } from "./audit.repository";

/** Contrat minimal que les autres modules utilisent pour consigner une action sensible (D8). */
export interface AuditRecorder {
  record(entry: AuditEntryInput): Promise<void>;
}

/** Clés interdites dans les métadonnées : un mot de passe ou un jeton n'entre jamais dans le journal. */
const FORBIDDEN_KEYS = /pass(word)?|secret|token|hash/i;

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !FORBIDDEN_KEYS.test(key))
        .map(([key, v]) => [key, sanitize(v)]),
    );
  }
  return value;
}

export function createAuditService(repository: AuditRepository, logger: Logger): AuditRecorder {
  return {
    /** Ne rejette jamais : l'échec d'audit est journalisé côté serveur sans faire échouer l'opération métier. */
    async record(entry) {
      try {
        await repository.create({
          ...entry,
          metadata: entry.metadata === undefined ? undefined : (sanitize(entry.metadata) as AuditEntryInput["metadata"]),
        });
      } catch (error) {
        logger.error("Échec d'écriture du journal d'audit", { action: entry.action }, error);
      }
    },
  };
}
