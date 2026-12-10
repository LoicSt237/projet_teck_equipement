import type { FieldErrors } from "../../lib/useForm";
import { validateEmail, validateName, validateNewPassword } from "../auth/validation";

/**
 * Règles alignées sur le backend (src/modules/users/users.schemas.ts) : e-mail valide (200 max), mot de passe de 8 à 128 caractères,
 * prénom et nom de 1 à 100 caractères, rôle parmi les quatre rôles, téléphone et pays 100 max, poste rattaché au département choisi.
 */

export type UserField = "firstName" | "lastName" | "email" | "password" | "role" | "phone" | "country" | "departmentId" | "positionId";
export const USER_FIELDS: readonly UserField[] = ["firstName", "lastName", "email", "password", "role", "phone", "country", "departmentId", "positionId"];
export type UserValues = Record<UserField, string>;

export const EMPTY_USER: UserValues = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  role: "EMPLOYE",
  phone: "",
  country: "",
  departmentId: "",
  positionId: "",
};

const ROLES = ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"];

/** `positionDepartment` : département auquel appartient le poste choisi (l'API refuse un poste d'un autre département). */
export const validateUser = (positionDepartment: (positionId: string) => string | undefined) => (v: UserValues): FieldErrors<UserField> => {
  const errors: FieldErrors<UserField> = {};
  const set = <K extends UserField>(key: K, message: string | undefined) => {
    if (message) errors[key] = message;
  };
  set("firstName", validateName(v.firstName, "prénom"));
  set("lastName", validateName(v.lastName, "nom"));
  set("email", validateEmail(v.email));
  set("password", validateNewPassword(v.password));
  if (!ROLES.includes(v.role)) errors.role = "Choisissez un rôle.";
  if (v.phone.trim().length > 100) errors.phone = "Le téléphone ne doit pas dépasser 100 caractères.";
  if (v.country.trim().length > 100) errors.country = "Le pays ne doit pas dépasser 100 caractères.";
  if (v.positionId !== "") {
    if (v.departmentId === "") errors.positionId = "Choisissez d'abord le département du poste.";
    else if (positionDepartment(v.positionId) !== v.departmentId) errors.positionId = "Ce poste n'appartient pas au département choisi.";
  }
  return errors;
};
