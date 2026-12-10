import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

const uuid = z.string().uuid("Identifiant invalide");

export const idParams = z.object({ id: uuid });
export const itemParams = z.object({ id: uuid, itemId: uuid });

export const inventoryCreateSchema = z.object({
  title: z.string({ error: "Titre requis" }).trim().min(3, "3 caractères minimum").max(150),
  // Campagne par service : les équipements affectés au département (ou à ses postes, ou à ses utilisateurs) y sont ajoutés.
  departmentId: uuid.optional(),
});

export const addItemsSchema = z.object({
  equipmentIds: z.array(uuid).min(1, "Au moins un équipement").max(500, "500 équipements maximum"),
});

/** Pointage : trouvé ou non trouvé, avec une note facultative. */
export const checkItemSchema = z.object({
  found: z.boolean({ error: "« found » doit être vrai ou faux" }),
  note: z.string().trim().max(500).nullable().optional(),
  // Localisation constatée : enregistrée seulement si elle diffère de celle de l'équipement.
  foundLocation: z.string().trim().max(200).nullable().optional(),
});

export const inventoryListQuery = paginationSchema.extend({
  status: z.enum(["IN_PROGRESS", "COMPLETED"]).optional(),
  sortBy: z.enum(["startedAt", "title"]).default("startedAt"),
});

/** Délai (en mois) sans vérification au-delà duquel un équipement affecté est signalé. */
export const ghostsQuery = z.object({ months: z.coerce.number().int().min(1, "1 mois minimum").max(60, "60 mois maximum").default(6) });

export type InventoryListQuery = z.infer<typeof inventoryListQuery>;
export type CheckItemInput = z.infer<typeof checkItemSchema>;
