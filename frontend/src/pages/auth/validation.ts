/**
 * Règles de validation des formulaires d'authentification, alignées sur le backend (src/modules/auth/auth.schemas.ts) :
 * e-mail valide (200 max), mot de passe de 8 à 128 caractères à l'inscription, nom et prénom de 1 à 100 caractères.
 * Les messages sont rédigés pour l'utilisateur : ils disent quoi faire, sans le blâmer.
 */

export type { FieldErrors } from "../../lib/useForm";
import type { FieldErrors } from "../../lib/useForm";

// Volontairement simple : le serveur reste l'autorité (zod .email()). Une forme « x@y.z » sans espace suffit côté client.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(value: string): string | undefined {
  const v = value.trim();
  if (v === "") return "Saisissez votre adresse e-mail.";
  if (v.length > 200) return "L'adresse e-mail ne doit pas dépasser 200 caractères.";
  if (!EMAIL_SHAPE.test(v)) return "Cette adresse e-mail n'est pas valide. Exemple : prenom.nom@entreprise.com";
  return undefined;
}

/** À la connexion, aucune règle de longueur : on ne révèle rien de la politique de mots de passe. */
export function validateLoginPassword(value: string): string | undefined {
  return value === "" ? "Saisissez votre mot de passe." : undefined;
}

export function validateNewPassword(value: string): string | undefined {
  if (value === "") return "Choisissez un mot de passe.";
  if (value.length < 8) return "Le mot de passe doit contenir au moins 8 caractères.";
  if (value.length > 128) return "Le mot de passe ne doit pas dépasser 128 caractères.";
  return undefined;
}

export function validateName(value: string, label: "prénom" | "nom"): string | undefined {
  const v = value.trim();
  if (v === "") return `Saisissez votre ${label}.`;
  if (v.length > 100) return `Le ${label} ne doit pas dépasser 100 caractères.`;
  return undefined;
}

export type LoginField = "email" | "password";
export type RegisterField = "firstName" | "lastName" | "email" | "password";

export interface LoginValues {
  email: string;
  password: string;
}
export interface RegisterValues {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const compact = <K extends string>(errors: FieldErrors<K>): FieldErrors<K> =>
  Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined)) as FieldErrors<K>;

export const validateLogin = (v: LoginValues): FieldErrors<LoginField> =>
  compact<LoginField>({ email: validateEmail(v.email), password: validateLoginPassword(v.password) });

export const validateRegister = (v: RegisterValues): FieldErrors<RegisterField> =>
  compact<RegisterField>({
    firstName: validateName(v.firstName, "prénom"),
    lastName: validateName(v.lastName, "nom"),
    email: validateEmail(v.email),
    password: validateNewPassword(v.password),
  });
