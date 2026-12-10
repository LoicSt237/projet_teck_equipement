import { expect, test } from "@playwright/test";

/**
 * Captures de référence de la galerie des maquettes mobiles (/design/mobile) : 3 largeurs × 2 thèmes, page entière, comparées
 * aux images de `e2e/__snapshots__/` pour détecter une régression visuelle.
 *
 * Les images dépendent du système et des polices : elles sont produites ici (Windows, Chrome) et ne sont donc comparées que sur
 * demande (`VISUAL=1`), pas dans la CI Linux. Lancer : `VISUAL=1 npx playwright test e2e/mobile-gallery.visual.spec.ts` ;
 * après un changement voulu de la galerie : ajouter `--update-snapshots`, relire les images modifiées, les committer.
 */
test.skip(!process.env.VISUAL, "Comparaison visuelle sur demande (VISUAL=1) : images propres à la machine de référence.");

const WIDTHS = ["360", "390", "430"] as const;
const THEMES = [["Clair", "clair"], ["Sombre", "sombre"]] as const;

for (const width of WIDTHS) {
  for (const [label, name] of THEMES) {
    test(`galerie ${width} px · ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.addInitScript(() => window.localStorage.setItem("equipcore-theme", "light"));
      await page.goto("/design/mobile");
      await page.getByRole("heading", { level: 1, name: "Maquettes mobiles" }).waitFor();
      await page.getByRole("radio", { name: `${width} px` }).check();
      await page.getByRole("radio", { name: label }).check();
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600); // fin des fondus d'entrée et des mesures de mise en page
      await expect(page).toHaveScreenshot(`galerie-${width}-${name}.png`, { fullPage: true, animations: "disabled", maxDiffPixelRatio: 0.01 });
    });
  }
}
