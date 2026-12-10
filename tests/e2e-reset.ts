import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../src/scripts/seed-demo";

/**
 * Remet la base de TEST à zéro puis y charge le jeu de démonstration (utilisé par les tests Playwright contre l'API réelle).
 * Refuse toute base qui n'est pas explicitement la base de test : on ne vide jamais la base de développement par erreur.
 */
const url = process.env.TEST_DATABASE_URL;
if (!url || !/_test(\?|$)/.test(url)) {
  console.error("TEST_DATABASE_URL doit désigner une base dont le nom se termine par _test.");
  process.exit(1);
}

async function main() {
  const db = new PrismaClient({ datasources: { db: { url } } });
  await db.$executeRawUnsafe(
    `TRUNCATE "AuditLog","InventoryItem","Inventory","Return","Transfer","Assignment","Equipment","Supplier","Category","RefreshToken","User","Position","Department" RESTART IDENTITY CASCADE`,
  );
  const summary = await seedDemo(db as never, { ...process.env, NODE_ENV: "test", BCRYPT_ROUNDS: "4" });
  console.log("Base de test réinitialisée :", JSON.stringify(summary));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
