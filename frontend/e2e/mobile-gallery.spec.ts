import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Galerie des maquettes mobiles (/design/mobile) : pour chacune des trois largeurs de téléphone et chacun des deux thèmes du CADRE,
 * aucun défilement horizontal de la page, aucune violation d'accessibilité grave, et des cibles tactiles d'au moins 44 px.
 */
const WIDTHS = ["360", "390", "430"] as const;
const THEMES = [
  ["Clair", "light"],
  ["Sombre", "dark"],
] as const;

for (const width of WIDTHS) {
  for (const [label, theme] of THEMES) {
    test.describe(`${width} px · ${theme}`, () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test.beforeEach(async ({ page }) => {
        await page.goto("/design/mobile");
        await page.getByRole("heading", { level: 1, name: "Maquettes mobiles" }).waitFor();
        await page.getByRole("radio", { name: `${width} px` }).check();
        await page.getByRole("radio", { name: label }).check();
      });

      test("pas de défilement horizontal de la page", async ({ page }) => {
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
        expect(scrollWidth, `contenu de ${scrollWidth}px dans une fenêtre de ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
      });

      test("aucune violation axe grave (contrastes du cadre compris)", async ({ page }) => {
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        const report = serious.map((v) => `${v.id} (${v.impact}) : ${v.help}\n   ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`).join("\n");
        expect(serious, `\n${report}\n`).toEqual([]);
      });

      test("cibles tactiles de 44 px au moins (barre basse, boutons, champs)", async ({ page }) => {
        const small = await page.evaluate(() => {
          const frames = [...document.querySelectorAll<HTMLElement>('[role="region"][aria-label^="Aperçu"]')];
          const found: string[] = [];
          for (const frame of frames) {
            for (const el of frame.querySelectorAll<HTMLElement>("a[href], button, input, select")) {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              // Cases et boutons radio : la cible est l'étiquette entière, pas le carré.
              if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) continue;
              if (r.height < 43.5 || r.width < 43.5) found.push(`${el.tagName.toLowerCase()} « ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)} » ${Math.round(r.width)}×${Math.round(r.height)}`);
            }
          }
          return found;
        });
        expect(small, `cibles trop petites :\n${small.join("\n")}`).toEqual([]);
      });
    });
  }
}
