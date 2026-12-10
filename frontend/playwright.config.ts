import { defineConfig } from "@playwright/test";

/**
 * Tests de bout en bout (navigateur réel) : aucun défilement horizontal (8.1) et audit d'accessibilité axe (8.2) sur chaque écran,
 * dans les deux thèmes. Ils s'exécutent sur la version compilée (`vite preview`) avec le Chrome installé sur la machine : pas de
 * navigateur à télécharger. Lancer : `npm run build && npm run test:e2e`.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  timeout: 30_000,
  // Captures de référence sans suffixe de système : une seule série, celle de la machine de référence (voir mobile-gallery.visual.spec.ts).
  snapshotPathTemplate: "{testDir}/__snapshots__/{arg}{ext}",
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: "http://127.0.0.1:4173", channel: "chrome" },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
