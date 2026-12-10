import type { FieldErrors } from "../../lib/useForm";

/** Règles alignées sur le backend (src/modules/organization/organization.schemas.ts) : nom de 2 à 100 caractères, description 500 max. */

export type DepartmentField = "name" | "description" | "isActive";
export const DEPARTMENT_FIELDS: readonly DepartmentField[] = ["name", "description", "isActive"];
export type DepartmentValues = Record<DepartmentField, string>;

export function validateDepartment(v: DepartmentValues): FieldErrors<DepartmentField> {
  const errors: FieldErrors<DepartmentField> = {};
  const name = v.name.trim();
  if (name === "") errors.name = "Saisissez le nom du département.";
  else if (name.length < 2) errors.name = "Le nom doit contenir au moins 2 caractères.";
  else if (name.length > 100) errors.name = `Le nom ne doit pas dépasser 100 caractères (${name.length - 100} en trop).`;
  if (v.description.length > 500) errors.description = `La description ne doit pas dépasser 500 caractères (${v.description.length - 500} en trop).`;
  return errors;
}

/** Noms comparés sans tenir compte de la casse ni des espaces de bord : « Logistique » et « logistique » sont le même département. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
