import { z } from "zod";
import { ROLES } from "../../shared/auth/permissions";
import { paginationSchema } from "../../shared/pagination";

export const MIN_PASSWORD_LENGTH = 8;

export const passwordSchema = z
  .string({ error: "Mot de passe requis" })
  .min(MIN_PASSWORD_LENGTH, `${MIN_PASSWORD_LENGTH} caractères minimum`)
  .max(128, "128 caractères maximum");

const text = (max = 100) => z.string().trim().min(1).max(max);
const optionalText = z.string().trim().max(100).nullable().optional();
const uuid = z.string().uuid();
const roleEnum = z.enum(ROLES, { error: `Rôle invalide (${ROLES.join(", ")})` });

export const idParams = z.object({ id: uuid });

/** Création par un administrateur : rôle choisi, rattachement facultatif. */
export const userCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail invalide").max(200),
  password: passwordSchema,
  firstName: text(),
  lastName: text(),
  role: roleEnum.default("EMPLOYE"),
  phone: optionalText,
  country: optionalText,
  departmentId: uuid.nullable().optional(),
  positionId: uuid.nullable().optional(),
});

/** Profil modifiable par son propriétaire (le rattachement reste réservé aux administrateurs). */
export const profileUpdateSchema = z
  .object({
    firstName: text().optional(),
    lastName: text().optional(),
    phone: optionalText,
    country: optionalText,
    departmentId: uuid.nullable().optional(),
    positionId: uuid.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Au moins un champ à modifier");

export const roleUpdateSchema = z.object({ role: roleEnum });

export const userListQuery = paginationSchema.extend({
  search: z.string().trim().optional(),
  role: roleEnum.optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  departmentId: uuid.optional(),
  sortBy: z.enum(["lastName", "firstName", "email", "createdAt"]).default("lastName"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export type UserCreate = z.infer<typeof userCreateSchema>;
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
export type UserListQuery = z.infer<typeof userListQuery>;
