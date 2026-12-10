/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// La version affichée dans le pied de page vient de package.json : une seule source, jamais recopiée à la main.
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // ALLOWED_HOSTS (ex. « .trycloudflare.com ») : noms d'hôte acceptés derrière un tunnel HTTPS pour essayer sur téléphone (voir README).
  server: { port: 5173, allowedHosts: process.env.ALLOWED_HOSTS?.split(",") },
  preview: { allowedHosts: process.env.ALLOWED_HOSTS?.split(",") },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    // Les jetons sont lus en texte brut (tokens.css?raw) : Vitest doit laisser le contenu CSS intact.
    css: true,
  },
});
