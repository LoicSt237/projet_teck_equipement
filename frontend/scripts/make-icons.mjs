/**
 * Génère les icônes de l'application installable à partir de public/favicon.svg (même pictogramme, mêmes couleurs).
 * Lancé à la main (`node scripts/make-icons.mjs`) ; les PNG produits sont versionnés dans public/icons/.
 * Rendu par Chromium (déjà requis par les tests e2e) : aucune dépendance supplémentaire.
 *
 *  - icon-192.png, icon-512.png : coins arrondis, fond transparent autour.
 *  - icon-maskable-512.png      : plein cadre, pictogramme dans la zone sûre centrale (80 %), pour les masques d'Android.
 *  - apple-touch-icon.png (180) : plein cadre, sans transparence (iOS arrondit lui-même).
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "icons");
mkdirSync(out, { recursive: true });

const BG = "#1d4ed8";
const GLYPH = "M16 7 7 11.5v9L16 25l9-4.5v-9L16 7Zm0 2.3 5.9 2.9L16 15.1l-5.9-2.9L16 9.3Zm-7 4.6 6 3v6.6l-6-3v-6.6Zm8 9.6v-6.6l6-3v6.6l-6 3Z";

/** `scale` : part du cadre occupée par le pictogramme ; `radius` : arrondi du fond (en unités du viewBox 32). */
const svg = ({ radius, scale }) => {
  const t = (32 - 32 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%"><rect width="32" height="32" rx="${radius}" fill="${BG}"/><g transform="translate(${t} ${t}) scale(${scale})"><path d="${GLYPH}" fill="#ffffff"/></g></svg>`;
};

const targets = [
  { file: "icon-192.png", size: 192, radius: 7, scale: 1 },
  { file: "icon-512.png", size: 512, radius: 7, scale: 1 },
  { file: "icon-maskable-512.png", size: 512, radius: 0, scale: 0.8 },
  { file: "apple-touch-icon.png", size: 180, radius: 0, scale: 0.86 },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const { file, size, radius, scale } of targets) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg({ radius, scale })}`);
  writeFileSync(join(out, file), await page.screenshot({ omitBackground: true, type: "png" }));
  await page.close();
  console.log(`public/icons/${file} (${size}×${size})`);
}
await browser.close();
