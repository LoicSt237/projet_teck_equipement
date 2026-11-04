import { PrismaClient } from "@prisma/client";

/** Client branché sur la base de test ; global-setup a déjà fixé DATABASE_URL dessus. */
export function testClient() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL manquante");
  return new PrismaClient({ datasourceUrl: url });
}

/** Vide toutes les tables métier (ordre sans importance grâce à TRUNCATE ... CASCADE). */
export async function resetDb(db: PrismaClient) {
  await db.$executeRawUnsafe(
    `TRUNCATE "AuditLog","InventoryItem","Inventory","Return","Transfer","Assignment","Equipment","Supplier","Category","RefreshToken","User","Position","Department" RESTART IDENTITY CASCADE`,
  );
}
