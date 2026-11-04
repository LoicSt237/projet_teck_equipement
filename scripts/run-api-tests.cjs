// Lance l'API compilée sur la base de TEST, exécute la collection Postman avec Newman, puis arrête l'API.
// Usage : npm run test:api   (après `npm run build`)
// En CI, TEST_DATABASE_URL est fournie par le workflow ; en local, elle vient du fichier .env.
const { spawn, spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
process.chdir(root);
if (existsSync(".env")) process.loadEnvFile(".env");

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) fail("TEST_DATABASE_URL est obligatoire pour les tests d'API");
if (testUrl === process.env.DATABASE_URL) fail("TEST_DATABASE_URL doit différer de DATABASE_URL (la base serait vidée)");
if (!existsSync("dist/server.js")) fail("dist/server.js introuvable : lancez d'abord `npm run build`");

const port = process.env.API_TEST_PORT || "3999";
const baseUrl = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  DATABASE_URL: testUrl,
  SHADOW_DATABASE_URL: process.env.SHADOW_DATABASE_URL ?? testUrl,
  NODE_ENV: "test",
  PORT: port,
  PUBLIC_BASE_URL: baseUrl,
  JWT_SECRET: process.env.JWT_SECRET || "ci-secret-ci-secret-ci-secret-0123",
  // Limites larges pour la suite ; les tests de limitation de débit ciblent leurs propres seuils.
  RATE_LIMIT_GLOBAL: process.env.RATE_LIMIT_GLOBAL || "100000",
  RATE_LIMIT_AUTH: process.env.RATE_LIMIT_AUTH || "100000",
  RATE_LIMIT_PUBLIC: process.env.RATE_LIMIT_PUBLIC || "100000",
  ADMIN_EMAIL: process.env.API_TEST_ADMIN_EMAIL || "admin@example.test",
  ADMIN_PASSWORD: process.env.API_TEST_ADMIN_PASSWORD || "Secret!2024",
  BCRYPT_ROUNDS: "4",
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, label) {
  const result = spawnSync(command, args, { env, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) fail(`${label} a échoué (code ${result.status})`);
}

async function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return;
    } catch {
      /* le serveur démarre */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  fail("L'API n'a pas répondu sur /health à temps");
}

function resetDatabase() {
  // Base de TEST uniquement (garde-fou plus haut) : on repart d'un état connu pour que les scénarios soient déterministes.
  const sql = `TRUNCATE "AuditLog","InventoryItem","Inventory","Return","Transfer","Assignment","Equipment","Supplier","Category","RefreshToken","User","Position","Department" RESTART IDENTITY CASCADE;`;
  const result = spawnSync("npx", ["prisma", "db", "execute", "--stdin", "--schema", "prisma/schema.prisma"], {
    env,
    input: sql,
    stdio: ["pipe", "inherit", "inherit"],
    shell: process.platform === "win32",
  });
  if (result.status !== 0) fail("Remise à zéro de la base de test impossible");
}

async function main() {
  run("npx", ["prisma", "migrate", "deploy"], "Migrations");
  resetDatabase();
  run("node", ["dist/scripts/bootstrap-admin.js"], "Amorçage de l'administrateur");

  const server = spawn("node", ["dist/server.js"], { env, stdio: ["ignore", "inherit", "inherit"] });
  let exited = false;
  server.on("exit", () => (exited = true));
  const stop = () => {
    if (!exited) server.kill();
  };
  process.on("exit", stop);

  let code;
  try {
    await waitForHealth();
    const args = [
      "newman",
      "run",
      "tests/postman/teck-equipement.postman_collection.json",
      "--env-var",
      `baseUrl=${baseUrl}`,
      "--env-var",
      `adminEmail=${env.ADMIN_EMAIL}`,
      "--env-var",
      `adminPassword=${env.ADMIN_PASSWORD}`,
      "--reporters",
      "cli",
      "--timeout-request",
      "15000",
    ];
    // Dossiers demandés (ex. « audit public-sheet ») ; « setup » crée les comptes de chaque rôle et passe toujours en premier.
    const wanted = process.argv.slice(2).filter((name) => name !== "setup");
    if (wanted.length) for (const name of ["setup", ...wanted]) args.push("--folder", name);
    const result = spawnSync("npx", args, { env, stdio: "inherit", shell: process.platform === "win32" });
    code = result.status ?? 1;
  } finally {
    stop();
  }
  process.exit(code);
}

main();
