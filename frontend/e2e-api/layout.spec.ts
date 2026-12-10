import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Débordement horizontal et accessibilité (axe) des écrans branchés, avec les DONNÉES RÉELLES de l'API (listes longues,
 * noms et e-mails réels) : ce que les écrans fictifs ne montrent pas. L'administrateur voit tous les écrans.
 */
test.setTimeout(90_000);

const SCREENS = [
  { name: "tableau de bord", path: "/" },
  { name: "équipements", path: "/equipements" },
  { name: "nouvel équipement", path: "/equipements/nouveau" },
  { name: "affectations", path: "/affectations" },
  { name: "inventaires", path: "/inventaires" },
  { name: "équipements à surveiller", path: "/inventaires/fantomes" },
  { name: "scanner", path: "/scanner" },
  { name: "étiquettes", path: "/etiquettes" },
  { name: "départements", path: "/departements" },
  { name: "catégories", path: "/categories" },
  { name: "utilisateurs", path: "/utilisateurs" },
  { name: "audit", path: "/audit" },
  { name: "paramètres", path: "/parametres" },
  { name: "page introuvable", path: "/une-page-qui-n-existe-pas" },
];
const THEMES = ["light", "dark"] as const;
const VIEWPORTS = [
  { name: "mobile", width: 360, height: 800 },
  { name: "bureau", width: 1280, height: 800 },
];

let storageState: Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4300/connexion");
  await page.getByLabel(/^Adresse e-mail/).fill("admin@demo.local");
  await page.getByLabel(/^Mot de passe/).fill("Demo!2026pass");
  await page.getByLabel("Rester connecté sur cet appareil").check();
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).not.toHaveURL(/\/connexion/);
  storageState = await context.storageState();
  await context.close();
});

async function open(page: Page, path: string, theme: string) {
  await page.addInitScript((t) => window.localStorage.setItem("equipcore-theme", t), theme);
  await page.goto(path);
  await page.locator("h1").first().waitFor();
  await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test.describe(`API · ${theme} · ${viewport.name}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });
      for (const screen of SCREENS) {
        test(`${screen.name} : pas de défilement horizontal`, async ({ browser }) => {
          const context = await browser.newContext({ storageState, viewport: { width: viewport.width, height: viewport.height } });
          const page = await context.newPage();
          await open(page, screen.path, theme);
          const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
          expect(scrollWidth, `contenu de ${scrollWidth}px dans une fenêtre de ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
          await context.close();
        });
        test(`${screen.name} : aucune violation axe grave`, async ({ browser }) => {
          const context = await browser.newContext({ storageState, viewport: { width: viewport.width, height: viewport.height } });
          const page = await context.newPage();
          await open(page, screen.path, theme);
          const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
          const report = serious.map((v) => `${v.id} (${v.impact}) : ${v.help}\n   ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n   ")}`).join("\n");
          expect(serious, `\n${report}\n`).toEqual([]);
          await context.close();
        });
      }
    });
  }
}
