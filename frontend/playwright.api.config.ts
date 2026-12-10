import { defineConfig } from "@playwright/test";
import { execSync } from "node:child_process";
import { resolve } from "node:path";

/**
 * Tests de bout en bout contre l'API RÉELLE (mode `api`), sans Docker : base de test remise à zéro et rechargée avant chaque
 * lancement (`tests/e2e-reset.ts` à la racine), API sur 3300, frontend compilé en mode `api` servi sur 4300.
 * Prérequis : PostgreSQL local, base `*_test` migrée, `TEST_DATABASE_URL` dans le .env de la racine.
 * Lancer : `npm run test:e2e:api`. Les tests s'enchaînent dans l'ordre (un seul worker) : ils partagent la même base.
 */
const API = "http://127.0.0.1:3300";
const WEB = "http://127.0.0.1:4300";

execSync("npx tsx --env-file=.env tests/e2e-reset.ts", { cwd: "..", stdio: "inherit" });
// Caméra simulée : Chrome diffuse cette vidéo (un QR code « INV-0003 », le troisième équipement de la démonstration) à la place d'une webcam.
const QR_VIDEO = resolve(".e2e-media", "qr.y4m");
execSync(`node scripts/make-qr-video.cjs INV-0003 "${QR_VIDEO}"`, { stdio: "inherit" });
execSync("npx vite build --outDir dist-api --emptyOutDir", { stdio: "inherit", env: { ...process.env, VITE_API_MODE: "api", VITE_API_URL: API } });

export default defineConfig({
  testDir: "e2e-api",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: "list",
  use: {
    baseURL: WEB,
    channel: "chrome",
    permissions: ["camera"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${QR_VIDEO}`] },
  },
  webServer: [
    {
      // tests/e2e-api-server.ts impose la base de test ; la limitation de débit est relevée (les tests se connectent souvent).
      command: "npx tsx --env-file=.env tests/e2e-api-server.ts",
      cwd: "..",
      url: `${API}/health`,
      reuseExistingServer: false,
      timeout: 90_000,
      env: { PORT: "3300", CORS_ORIGIN: WEB, PUBLIC_BASE_URL: API, NODE_ENV: "development", RATE_LIMIT_AUTH: "1000", RATE_LIMIT_GLOBAL: "100000" },
    },
    { command: "npx vite preview --outDir dist-api --host 127.0.0.1 --port 4300 --strictPort", url: WEB, reuseExistingServer: false, timeout: 60_000 },
  ],
});
