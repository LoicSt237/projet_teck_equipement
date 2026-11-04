import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Applique les migrations sur la base de TEST uniquement, jamais sur DATABASE_URL. */
export default function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL est obligatoire pour les tests d'intégration");
  if (url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL doit être différente de DATABASE_URL (risque d'effacer les données)");
  }
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });
}
