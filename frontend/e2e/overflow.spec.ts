import { expect, test } from "@playwright/test";
import { openScreen, SCREENS, THEMES } from "./screens";

/** 8.1 : à 360, 768 et 1280 px, dans les deux thèmes, la page ne défile jamais horizontalement. */
const WIDTHS = [360, 768, 1280];

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`${theme} · ${width} px`, () => {
      test.use({ viewport: { width, height: 800 } });
      for (const screen of SCREENS) {
        test(`${screen.name} : pas de défilement horizontal`, async ({ page }) => {
          await openScreen(page, screen.path, theme);
          const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
          }));
          expect(scrollWidth, `contenu de ${scrollWidth}px dans une fenêtre de ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
        });
      }
    });
  }
}
