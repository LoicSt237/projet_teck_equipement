import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * Scanner, inventaire par service, équipements à surveiller, fiche PDF et tableau de bord contre l'API RÉELLE.
 * La caméra est simulée par Chrome (voir playwright.api.config.ts) : elle « voit » le QR code INV-0003 en boucle.
 * Exécuté avant `vidage.spec.ts` (ordre alphabétique, un seul worker) qui supprime les données de démonstration.
 */
const API = "http://127.0.0.1:3300";
const PASSWORD = "Demo!2026pass";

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

test("la caméra lit le QR code et affiche l'équipement (scan simple)", async ({ page }) => {
  await login(page);
  await page.goto("/scanner");
  const recent = page.getByRole("list", { name: "Derniers scans" });
  await expect(recent.getByText(/INV-0003 : /)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "Ouvrir la fiche complète" })).toBeVisible();
  // Le même code reste devant la caméra : il n'est signalé qu'une fois.
  await page.waitForTimeout(4000);
  await expect(recent.getByText(/INV-0003 : /)).toHaveCount(1);
});

test("mode inventaire : le scan pointe l'équipement trouvé dans la campagne, vérifié côté API", async ({ page, request }) => {
  const token = await apiToken(request);
  const equipment = (await (await request.get(`${API}/equipments/by-inventory-number/INV-0003`, { headers: auth(token) })).json()).data;
  const created = await request.post(`${API}/inventories`, { headers: auth(token), data: { title: "Campagne e2e scanner" } });
  const campaignId = (await created.json()).data.id as string;
  await request.post(`${API}/inventories/${campaignId}/items`, { headers: auth(token), data: { equipmentIds: [equipment.id] } });

  await login(page);
  await page.goto("/scanner");
  await page.getByRole("option", { name: "Campagne e2e scanner" }).waitFor({ state: "attached" });
  await page.getByLabel("Mode inventaire").selectOption({ label: "Campagne e2e scanner" });
  await expect(page.getByText("0 / 1 équipements vérifiés")).toBeVisible();
  await expect(page.getByRole("list", { name: "Derniers scans" }).getByText(/INV-0003 vérifié/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("1 / 1 équipements vérifiés")).toBeVisible();

  const detail = (await (await request.get(`${API}/inventories/${campaignId}`, { headers: auth(token) })).json()).data;
  expect(detail.items[0]).toMatchObject({ found: true, result: "VERIFIED" });
  expect(detail.totals).toMatchObject({ total: 1, found: 1, verified: 1, unverified: 0 });
});

test("campagne par service : les équipements du service sont attendus, le détail montre le service", async ({ page, request }) => {
  const token = await apiToken(request);
  const departments = (await (await request.get(`${API}/departments?limit=100`, { headers: auth(token) })).json()).data as Array<{ id: string; name: string }>;
  const kpis = (await (await request.get(`${API}/dashboard/kpis`, { headers: auth(token) })).json()).data;
  const top = kpis.overview.topDepartments[0] as { name: string; count: number };
  expect(departments.some((d) => d.name === top.name)).toBe(true);

  await login(page);
  await page.goto("/inventaires");
  await page.getByRole("button", { name: "Nouvelle campagne" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nouvelle campagne d'inventaire" });
  await dialog.getByLabel(/^Titre/).fill("Inventaire e2e du service");
  await dialog.getByRole("option", { name: top.name }).waitFor({ state: "attached" });
  await dialog.getByLabel(/^Service/).selectOption({ label: top.name });
  await dialog.getByRole("button", { name: "Créer la campagne" }).click();

  await expect(page).toHaveURL(/\/inventaires\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inventaire e2e du service" })).toBeVisible();
  await expect(page.getByText(`· service : ${top.name}`)).toBeVisible();
  await expect(page.getByText(new RegExp(`0 sur ${top.count} équipements? retrouvés?`))).toBeVisible();
});

test("équipements à surveiller : carte du tableau de bord, liste avec motif, masquée pour un employé", async ({ page, request }) => {
  const token = await apiToken(request);
  const ghosts = (await (await request.get(`${API}/inventories/ghosts`, { headers: auth(token) })).json()).data as Array<{ name: string; inventoryNumber: string }>;
  expect(ghosts.length).toBeGreaterThan(0);

  await login(page);
  await expect(page.getByRole("link", { name: /Équipements à surveiller/ })).toContainText(String(ghosts.length));
  await page.getByRole("link", { name: /Équipements à surveiller/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Équipements à surveiller" })).toBeVisible();
  await expect(page.getByRole("link", { name: ghosts[0]!.name }).first()).toBeVisible();
  await expect(page.getByText(/Non vérifié depuis \d+ mois|Introuvable aux 2 derniers inventaires/).first()).toBeVisible();

  const employee = await page.context().newPage();
  await employee.goto("/connexion");
  await employee.evaluate(() => window.localStorage.clear());
  await login(employee, "employe@demo.local");
  await expect(employee.getByRole("link", { name: /Équipements à surveiller/ })).toHaveCount(0);
  await employee.goto("/inventaires/fantomes");
  await expect(employee.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
});

test("tableau de bord : situation, valeur du parc et services, chiffres identiques à ceux de l'API", async ({ page, request }) => {
  const token = await apiToken(request);
  const kpis = (await (await request.get(`${API}/dashboard/kpis`, { headers: auth(token) })).json()).data;
  await login(page);
  const situation = page.getByRole("list", { name: "Répartition par situation" });
  for (const [label, key] of [["En service", "inService"], ["En stock", "inStock"], ["En maintenance", "inMaintenance"], ["En panne", "broken"]] as const) {
    await expect(situation.locator("li", { hasText: label })).toContainText(String(kpis.overview.situation[key]));
  }
  await expect(page.getByRole("heading", { name: "Valeur du parc" })).toBeVisible();
  const top = kpis.overview.topDepartments[0] as { name: string; count: number };
  await expect(page.getByRole("meter", { name: top.name })).toHaveAttribute("aria-valuenow", String(top.count));
  await expect(page.getByText(/Maintenance ce mois/i)).toHaveCount(0);
});

test("fiche PDF : téléchargement depuis l'écran de l'équipement", async ({ page, request }) => {
  const token = await apiToken(request);
  const equipment = (await (await request.get(`${API}/equipments/by-inventory-number/INV-0003`, { headers: auth(token) })).json()).data;
  await login(page);
  await page.goto(`/equipements/${equipment.id}`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger la fiche en PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("fiche-INV-0003.pdf");
  const path = await file.path();
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(3000);
});

test("la fiche ouverte par le QR code est publique, sans connexion", async ({ page, request }) => {
  const token = await apiToken(request);
  const equipment = (await (await request.get(`${API}/equipments/by-inventory-number/INV-0003`, { headers: auth(token) })).json()).data;
  await page.goto(`/e/${equipment.id}`);
  await expect(page.getByRole("heading", { level: 1, name: equipment.name })).toBeVisible();
  await expect(page.getByText("INV-0003")).toBeVisible();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await expect(page.getByText(/Prix|Fournisseur|Historique/)).toHaveCount(0);
  await page.goto("/e/3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10");
  await expect(page.getByRole("heading", { level: 1, name: "Fiche introuvable" })).toBeVisible();
});

test("étiquettes : une planche imprimable pour les équipements choisis", async ({ page, request }) => {
  const token = await apiToken(request);
  const list = (await (await request.get(`${API}/equipments?limit=3&sortBy=createdAt&sortOrder=asc`, { headers: auth(token) })).json()).data as Array<{ id: string; inventoryNumber: string }>;
  await login(page);
  await page.goto(`/etiquettes?ids=${list.map((e) => e.id).join(",")}`);
  await expect(page.locator(".label")).toHaveCount(3);
  await expect(page.locator(".label svg[role=img]")).toHaveCount(3);
  for (const e of list) await expect(page.locator(".label", { hasText: e.inventoryNumber })).toBeVisible();
});
