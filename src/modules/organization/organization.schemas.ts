import { z } from "zod";
import { paginationSchema } from "../../shared/pagination";

const name = z.string().trim().min(2, "2 caractères minimum").max(100);
const description = z.string().trim().max(500).nullable().optional();

export const idParams = z.object({ id: z.string().uuid("Identifiant invalide") });

export const departmentCreateSchema = z.object({ name, description, isActive: z.boolean().optional() });
export const departmentUpdateSchema = departmentCreateSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier");
export const departmentListQuery = paginationSchema.extend({
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  search: z.string().trim().optional(),
  sortBy: z.enum(["name", "createdAt"]).default("name"),
});

export const positionCreateSchema = z.object({ name, description, departmentId: z.string().uuid() });
export const positionUpdateSchema = positionCreateSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier");
export const positionListQuery = paginationSchema.extend({
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  search: z.string().trim().optional(),
  departmentId: z.string().uuid().optional(),
  sortBy: z.enum(["name", "createdAt"]).default("name"),
});

export type DepartmentCreate = z.infer<typeof departmentCreateSchema>;
export type DepartmentUpdate = z.infer<typeof departmentUpdateSchema>;
export type DepartmentListQuery = z.infer<typeof departmentListQuery>;
export type PositionCreate = z.infer<typeof positionCreateSchema>;
export type PositionUpdate = z.infer<typeof positionUpdateSchema>;
export type PositionListQuery = z.infer<typeof positionListQuery>;
