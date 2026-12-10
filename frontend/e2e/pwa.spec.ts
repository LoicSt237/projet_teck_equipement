import { expect, test } from "@playwright/test";

/**
 * Installabilité (version de production servie par `vite preview` sur 127.0.0.1, contexte sécurisé) : manifeste et icônes servis,
 * service worker enregistré, critères d'installation de Chrome satisfaits, page « connexion requise » hors ligne, et AUCUNE donnée
 * dans les caches du navigateur. Les en-têtes propres à nginx se contrôlent sur le serveur de production (voir README).
 */
test.describe.configure({ mode: "serial" });

test("le manifeste et les icônes sont servis avec les bons types", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = await manifest.json();
  expect(body).toMatchObject({ display: "standalone", start_url: "/", scope: "/", lang: "fr" });
  for (const icon of body.icons as Array<{ src: string; type: string }>) {
    const response = await request.get(icon.src);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()["content-type"]).toContain(icon.type);
  }
  const worker = await request.get("/sw.js");
  expect(worker.headers()["content-type"]).toMatch(/javascript/);
});

test("Chrome ne signale aucune erreur d'installabilité et le service worker contrôle la page", async ({ page, context }) => {
  await page.goto("/connexion");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Le worker prend le contrôle (clients.claim) : un rechargement garantit que la page est contrôlée.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  const session = await context.newCDPSession(page);
  const { installabilityErrors } = (await session.send("Page.getInstallabilityErrors")) as { installabilityErrors: Array<{ errorId: string }> };
  // « in-incognito » : les contextes de test sont privés, Chrome n'y propose jamais l'installation. Ce n'est pas un défaut de l'application.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito")).toEqual([]);
});

test("aucune donnée en cache : seuls offline.html et son icône sont stockés, même après avoir parcouru l'application", async ({ page }) => {
  await page.goto("/connexion");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.goto("/inscription");
  await page.goto("/connexion");
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) out.push(new URL(request.url).pathname);
    return out.sort();
  });
  expect(cached).toEqual(["/icons/icon-192.png", "/offline.html"]);
});

test("sans réseau, l'ouverture affiche « Connexion requise » ; le réseau revenu, « Réessayer » recharge l'application", async ({ page, context }) => {
  await page.goto("/connexion");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.goto("/connexion").catch(() => undefined);
  await expect(page.getByRole("heading", { level: 1, name: "Connexion requise" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();

  await context.setOffline(false);
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
});

test("à la déconnexion, les service workers et les caches sont retirés", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole("button", { name: "Menu du compte" }).click();
  await page.getByRole("menuitem", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(0);
});
