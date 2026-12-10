import type { FieldErrors } from "../../lib/useForm";
import { validateNewPassword } from "../auth/validation";

/** Changement de mot de passe : mot de passe actuel, nouveau mot de passe de 8 à 128 caractères (règle de l'API), confirmation identique. */

export type PasswordField = "current" | "next" | "confirm";
export const PASSWORD_FIELDS: readonly PasswordField[] = ["current", "next", "confirm"];
export type PasswordValues = Record<PasswordField, string>;

export function validatePasswordChange(v: PasswordValues): FieldErrors<PasswordField> {
  const errors: FieldErrors<PasswordField> = {};
  if (v.current === "") errors.current = "Saisissez votre mot de passe actuel.";
  const next = validateNewPassword(v.next);
  if (next) errors.next = next;
  else if (v.next === v.current) errors.next = "Le nouveau mot de passe doit être différent de l'actuel.";
  if (v.confirm === "") errors.confirm = "Confirmez le nouveau mot de passe.";
  else if (!errors.next && v.confirm !== v.next) errors.confirm = "Les deux mots de passe ne correspondent pas.";
  return errors;
}
