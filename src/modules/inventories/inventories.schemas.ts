import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

const uuid = z.string().uuid("Identifiant invalide");

export const idParams = z.object({ id: uuid });
export const itemParams = z.object({ id: uuid, itemId: uuid });

export const inventoryCreateSchema = z.object({
  title: z.string({ error: "Titre requis" }).trim().min(3, "3 caractères minimum").max(150),
});

export const addItemsSchema = z.object({
  equipmentIds: z.array(uuid).min(1, "Au moins un équipement").max(500, "500 équipements maximum"),
});

/** Pointage : trouvé ou non trouvé, avec une note facultative. */
export const checkItemSchema = z.object({
  found: z.boolean({ error: "« found » doit être vrai ou faux" }),
  note: z.string().trim().max(500).nullable().optional(),
});

export const inventoryListQuery = paginationSchema.extend({
  status: z.enum(["IN_PROGRESS", "COMPLETED"]).optional(),
  sortBy: z.enum(["startedAt", "title"]).default("startedAt"),
});

export type InventoryListQuery = z.infer<typeof inventoryListQuery>;
export type CheckItemInput = z.infer<typeof checkItemSchema>;
