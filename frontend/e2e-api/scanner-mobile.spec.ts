import { devices, expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Scanner sur téléphone (émulation Pixel 7) contre l'API RÉELLE, avec la caméra simulée par Chrome (le QR code INV-0003 en boucle) :
 * feuille de résultat, compteur épinglé et pointage d'une campagne. Exécuté après `scanner.spec.ts` et avant `vidage.spec.ts`
 * (ordre alphabétique, un seul worker).
 */
const API = "http://127.0.0.1:3300";
const PASSWORD = "Demo!2026pass";
const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
void _ignored;
test.use(pixel);

async function login(page: Page, email = "admin@demo.local") {
  await page.goto("/connexion");
  await page.getByLabel(/^Adresse e-mail/).fill(email);
  await page.getByLabel(/^Mot de passe/).fill(PASSWORD);
  await page.getByLabel("Rester connecté sur cet appareil").check();
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).not.toHaveURL(/\/connexion/);
}
async function apiToken(request: APIRequestContext, email = "admin@demo.local"): Promise<string> {
  const response = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  return (await response.json()).data.accessToken as string;
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

test("scan simple : la feuille de résultat identifie l'équipement et la page ne déborde pas", async ({ page }) => {
  await login(page);
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Scanner" }).tap();
  const sheet = page.getByRole("status", { name: /Résultat du scan : Équipement identifié/ });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await expect(sheet.getByText("INV-0003")).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Ouvrir la fiche complète" })).toBeVisible();
  // La feuille ne masque pas la barre basse : le scanner central reste accessible.
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Scanner" })).toBeVisible();
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  await sheet.getByRole("button", { name: "Fermer le résultat" }).tap();
  await expect(sheet).toHaveCount(0);
});

test("mode inventaire : compteur épinglé, pointage « Équipement vérifié », vérifié côté API", async ({ page, request }) => {
  const token = await apiToken(request);
  const equipment = (await (await request.get(`${API}/equipments/by-inventory-number/INV-0003`, { headers: auth(token) })).json()).data;
  const created = await request.post(`${API}/inventories`, { headers: auth(token), data: { title: "Campagne e2e mobile" } });
  const campaignId = (await created.json()).data.id as string;
  await request.post(`${API}/inventories/${campaignId}/items`, { headers: auth(token), data: { equipmentIds: [equipment.id] } });

  await login(page);
  await page.goto("/scanner");
  await page.getByRole("option", { name: "Campagne e2e mobile" }).waitFor({ state: "attached" });
  await page.getByLabel("Mode inventaire").selectOption({ label: "Campagne e2e mobile" });
  await expect(page.getByText("0 / 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: /Résultat du scan : Équipement vérifié/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: /Équipements de « Campagne e2e mobile »/ }).getByText("Vérifié")).toBeVisible();

  const detail = (await (await request.get(`${API}/inventories/${campaignId}`, { headers: auth(token) })).json()).data;
  expect(detail.items[0]).toMatchObject({ found: true, result: "VERIFIED" });
});
