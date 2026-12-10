import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openScreen, SCREENS, THEMES } from "./screens";

/**
 * 8.2 : audit axe (WCAG 2.0 / 2.1 A et AA) de chaque écran dans les deux thèmes, en vue mobile et bureau.
 * Aucune violation « grave » (serious) ou « critique » (critical) ne doit subsister.
 */
// L'analyse axe de la page catalogue (très longue) dépasse parfois 30 s quand plusieurs navigateurs tournent en parallèle.
test.setTimeout(90_000);

const VIEWPORTS = [
  { name: "mobile", width: 375, height: 800 },
  { name: "bureau", width: 1280, height: 800 },
];

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test.describe(`${theme} · ${viewport.name}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });
      for (const screen of SCREENS) {
        test(`${screen.name} : aucune violation grave`, async ({ page }) => {
          await openScreen(page, screen.path, theme);
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
          const report = serious.map((v) => `${v.id} (${v.impact}) : ${v.help}\n   ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`).join("\n");
          expect(serious, `\n${report}\n`).toEqual([]);
        });
      }
    });
  }
}
