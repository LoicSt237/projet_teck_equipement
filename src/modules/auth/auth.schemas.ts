import { z } from "zod";

const password = z.string({ error: "Mot de passe requis" }).min(8, "8 caractères minimum").max(128, "128 caractères maximum");
const email = z.string({ error: "E-mail requis" }).trim().toLowerCase().email("E-mail invalide").max(200);
const name = z.string({ error: "Champ requis" }).trim().min(1, "Champ requis").max(100);

/**
 * Le rôle n'est volontairement pas déclaré : Zod ignore les clés inconnues, donc un `role: "ADMIN"` envoyé à
 * l'inscription est écarté avant d'atteindre le service, qui force de toute façon `EMPLOYE`.
 */
export const registerSchema = z.object({ email, password, firstName: name, lastName: name });

/** À la connexion, le mot de passe n'est pas soumis à la règle de longueur : on ne révèle rien sur sa politique. */
export const loginSchema = z.object({ email, password: z.string({ error: "Mot de passe requis" }).min(1).max(128) });

export const refreshSchema = z.object({ refreshToken: z.string().min(10).max(500) });

export const verifyPasswordSchema = z.object({ password: z.string().min(1).max(128) });

/**
 * Changement de mot de passe par l'utilisateur connecté. `refreshToken` (facultatif) est celui de la session en cours :
 * il reste valide, toutes les autres sessions sont révoquées ; sans lui, toutes le sont.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: "Mot de passe actuel requis" }).min(1, "Mot de passe actuel requis").max(128),
    newPassword: password,
    refreshToken: z.string().min(10).max(500).optional(),
  })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Le nouveau mot de passe doit être différent de l'actuel" });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
