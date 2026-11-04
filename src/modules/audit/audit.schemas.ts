import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

/** Catégorie d'action = module d'origine de l'entrée. */
export const AUDIT_CATEGORIES = [
  "auth",
  "users",
  "organization",
  "equipment",
  "assignments",
  "inventories",
  "import-export",
] as const;

export const auditListQuery = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  category: z.enum(AUDIT_CATEGORIES, { error: `Catégorie inconnue (${AUDIT_CATEGORIES.join(", ")})` }).optional(),
  date: z.iso.date({ error: "Date invalide (AAAA-MM-JJ attendu)" }).optional(),
  actorId: z.string().uuid().optional(),
  // Toujours du plus récent au plus ancien.
  sortOrder: z.literal("desc").default("desc"),
});

export const auditIdParams = z.object({ id: z.string().uuid("Identifiant invalide") });

export type AuditListQuery = z.infer<typeof auditListQuery>;
