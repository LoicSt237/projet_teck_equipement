import bcrypt from "bcrypt";
import { z } from "zod";
import { prisma, type Db } from "../db/client";

const inputSchema = z.object({
  ADMIN_EMAIL: z.string({ error: "ADMIN_EMAIL est obligatoire" }).email("ADMIN_EMAIL doit être un e-mail valide"),
  ADMIN_PASSWORD: z
    .string({ error: "ADMIN_PASSWORD est obligatoire" })
    .min(8, "ADMIN_PASSWORD doit contenir au moins 8 caractères"),
  ADMIN_FIRST_NAME: z.string().min(1).default("Admin"),
  ADMIN_LAST_NAME: z.string().min(1).default("Principal"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
});

export type BootstrapResult = { created: boolean; email: string };

/**
 * Crée le premier administrateur à partir de variables d'environnement.
 * Idempotent : si un compte existe déjà avec cet e-mail, rien n'est modifié (ni mot de passe, ni rôle).
 * Aucun identifiant par défaut n'est codé en dur.
 */
export async function bootstrapAdmin(db: Db, env: NodeJS.ProcessEnv): Promise<BootstrapResult> {
  const parsed = inputSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join("; ");
    throw new Error(`Amorçage impossible — ${detail}`);
  }
  const input = parsed.data;
  const email = input.ADMIN_EMAIL.trim().toLowerCase();

  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return { created: false, email };

  const passwordHash = await bcrypt.hash(input.ADMIN_PASSWORD, input.BCRYPT_ROUNDS);
  try {
    await db.user.create({
      data: {
        email,
        passwordHash,
        role: "ADMIN",
        isActive: true,
        firstName: input.ADMIN_FIRST_NAME,
        lastName: input.ADMIN_LAST_NAME,
      },
    });
  } catch (error) {
    // Deux amorçages simultanés : le second échoue sur l'unicité de l'e-mail, ce qui reste un succès idempotent.
    if ((error as { code?: string }).code === "P2002") return { created: false, email };
    throw error;
  }
  return { created: true, email };
}

if (require.main === module) {
  bootstrapAdmin(prisma, process.env)
    .then((result) => {
      console.info(
        result.created
          ? `Administrateur créé : ${result.email}`
          : `Administrateur déjà présent : ${result.email} (aucune modification)`,
      );
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
