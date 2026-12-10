import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { openScreen, THEMES } from "./screens";

/**
 * Coque mobile en émulation de téléphones (iPhone 14, Pixel 7) : barre basse à cinq emplacements avec le scanner au centre,
 * accès au scanner en un geste, pas de débordement horizontal, accessibilité, deux thèmes. Mode fictif (aucune API).
 * (`defaultBrowserType` est retiré : ces tests s'exécutent dans le Chrome installé, l'émulation porte sur l'écran et le tactile.)
 */
const PHONES = [
  ["iPhone 14", devices["iPhone 14"]],
  ["Pixel 7", devices["Pixel 7"]],
] as const;

for (const [name, descriptor] of PHONES) {
  const { defaultBrowserType: _ignored, ...phone } = descriptor;
  void _ignored;
  for (const theme of THEMES) {
    test.describe(`${name} · ${theme}`, () => {
      test.use(phone);

      test("barre basse : Accueil, Parc, Scanner au centre, Inventaires, Plus ; cibles de 44 px au moins", async ({ page }) => {
        await openScreen(page, "/", theme);
        const bar = page.getByRole("navigation", { name: "Navigation principale" });
        await expect(bar).toBeVisible();
        const labels = await bar.getByRole("link").allTextContents();
        expect(labels.map((l) => l.trim())).toEqual(["Accueil", "Parc", "Scanner", "Inventaires"]);
        await expect(bar.getByRole("button", { name: "Plus" })).toBeVisible();
        // Le scanner est la cible la plus grande, au milieu de la barre.
        const box = async (label: string) => (await bar.getByRole("link", { name: label }).boundingBox())!;
        const scanner = await box("Scanner");
        const viewport = page.viewportSize()!;
        expect(Math.abs(scanner.x + scanner.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(viewport.width * 0.06);
        for (const label of ["Accueil", "Parc", "Scanner", "Inventaires"]) {
          const b = await box(label);
          expect(b.width, `${label} : largeur`).toBeGreaterThanOrEqual(44);
          expect(b.height, `${label} : hauteur`).toBeGreaterThanOrEqual(44);
        }
      });

      test("le scanner est à un geste depuis une fiche d'équipement", async ({ page }) => {
        await openScreen(page, "/equipements/b1000000-0000-4000-8000-000000000001", theme);
        await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Scanner" }).tap();
        await expect(page).toHaveURL(/\/scanner$/);
        await expect(page.getByRole("heading", { level: 1, name: "Scanner" })).toBeVisible();
      });

      test("« Plus » ouvre le tiroir des autres destinations (tactile)", async ({ page }) => {
        await openScreen(page, "/", theme);
        await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Plus" }).tap();
        const drawer = page.getByRole("dialog", { name: "Navigation" });
        await expect(drawer.getByRole("link", { name: "Affectations" })).toBeVisible();
        await expect(drawer.getByRole("link", { name: "Rapports" })).toBeVisible();
      });

      for (const [screen, path] of [["accueil", "/"], ["scanner", "/scanner"], ["équipements", "/equipements"]] as const) {
        test(`${screen} : pas de défilement horizontal, aucune violation axe grave`, async ({ page }) => {
          await openScreen(page, path, theme);
          const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
          expect(scrollWidth, `contenu de ${scrollWidth}px dans ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
          expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
        });
      }
    });
  }
}
