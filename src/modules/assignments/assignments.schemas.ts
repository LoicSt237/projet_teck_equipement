import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

const uuid = z.string().uuid("Identifiant invalide");
const dateInput = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], { error: "Date invalide (format ISO attendu)" })
  .transform((v) => new Date(v))
  .nullable()
  .optional();

export const ASSIGNEE_TYPES = ["USER", "DEPARTMENT", "POSITION"] as const;
export const RETURN_CONDITIONS = ["GOOD", "DAMAGED", "LOST"] as const;
export const ASSIGNMENT_STATUSES = ["ACTIVE", "RETURNED", "TRANSFERRED"] as const;

export const idParams = z.object({ id: uuid });

const assigneeFields = {
  assigneeType: z.enum(ASSIGNEE_TYPES, { error: `Type de bénéficiaire inconnu (${ASSIGNEE_TYPES.join(", ")})` }),
  assigneeId: uuid,
  expectedReturnAt: dateInput,
  conditionOnAssign: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
};

/** Affectation d'un seul équipement. */
export const assignmentCreateSchema = z.object({ equipmentId: uuid, ...assigneeFields });

/** Affectation groupée : tout ou rien, à un même bénéficiaire. */
export const bulkAssignmentSchema = z.object({
  equipmentIds: z.array(uuid).min(1, "Au moins un équipement").max(200, "200 équipements maximum"),
  ...assigneeFields,
});

export const transferSchema = z.object({ toUserId: uuid, reason: z.string().trim().max(500).nullable().optional() });

export const returnSchema = z.object({
  condition: z.enum(RETURN_CONDITIONS, { error: `Condition inconnue (${RETURN_CONDITIONS.join(", ")})` }),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const assignmentListQuery = paginationSchema.extend({
  equipmentId: uuid.optional(),
  assigneeType: z.enum(ASSIGNEE_TYPES).optional(),
  assigneeId: uuid.optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
  sortBy: z.enum(["assignedAt", "createdAt"]).default("assignedAt"),
});

export type AssigneeType = (typeof ASSIGNEE_TYPES)[number];
export type AssignmentCreate = z.infer<typeof assignmentCreateSchema>;
export type BulkAssignment = z.infer<typeof bulkAssignmentSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
export type ReturnInput = z.infer<typeof returnSchema>;
export type AssignmentListQuery = z.infer<typeof assignmentListQuery>;
