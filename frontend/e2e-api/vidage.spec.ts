import { expect, test, type Page } from "@playwright/test";

/**
 * Import de fichier et vidage des listes contre l'API RÉELLE. Fichier exécuté EN DERNIER (ordre alphabétique, un seul worker) :
 * le vidage supprime les données de démonstration que les autres parcours utilisent.
 */
const PASSWORD = "Demo!2026pass";

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel(/^Adresse e-mail/).fill(email);
  await page.getByLabel(/^Mot de passe/).fill(PASSWORD);
  await page.getByLabel("Rester connecté sur cet appareil").check();
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).not.toHaveURL(/\/connexion/);
}

async function confirmPurge(page: Page, dialogName: string, password: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByLabel(/^Votre mot de passe/).fill(password);
  await dialog.getByRole("button", { name: "Vider la liste" }).click();
  return dialog;
}

test("import d'un fichier CSV d'équipements : aperçu, correspondance, création", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.goto("/equipements");
  await page.getByRole("button", { name: "Importer" }).click();
  const dialog = page.getByRole("dialog", { name: "Importer des équipements" });
  const csv = "Désignation,N° de série,Catégorie,Marque\nPortable import e2e,E2E-IMP-1,Ordinateurs portables,Dell\nÉcran import e2e,E2E-IMP-2,Écrans,HP\n";
  await dialog.getByLabel("Fichier à importer").setInputFiles({ name: "parc.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await dialog.getByRole("button", { name: "Analyser le fichier" }).click();
  await expect(dialog.getByText("Correspondance des colonnes")).toBeVisible();
  await expect(dialog.getByLabel("Colonne « Désignation »")).toHaveValue("name");
  await expect(dialog.getByRole("status")).toContainText("2 équipements à créer");
  await dialog.getByRole("button", { name: "Importer 2 équipements" }).click();
  await expect(dialog.getByText("2 équipements", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Rechercher").fill("E2E-IMP");
  await expect(page.getByRole("row", { name: /E2E-IMP-1/ })).toBeVisible();
});

test("un fichier invalide est refusé par l'écran, sans appel à l'API", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.goto("/equipements");
  await page.getByRole("button", { name: "Importer" }).click();
  const dialog = page.getByRole("dialog", { name: "Importer des équipements" });
  await dialog.getByLabel("Fichier à importer").setInputFiles({ name: "parc.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(dialog.getByText(/Format non pris en charge/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Analyser le fichier" })).toBeDisabled();
});

test("un responsable peut importer mais ne voit aucun bouton « Vider la liste »", async ({ page }) => {
  await login(page, "responsable@demo.local");
  await page.goto("/equipements");
  await expect(page.getByRole("button", { name: "Importer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Vider la liste" })).toHaveCount(0);
  await page.goto("/categories");
  await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
});

test("vidage : catégories refusées tant qu'il reste des équipements, mot de passe faux refusé, puis tout est vidé", async ({ page }) => {
  await login(page, "admin@demo.local");

  // 1. Les catégories contiennent des équipements : refus expliqué.
  await page.goto("/categories");
  await page.getByRole("button", { name: "Vider la liste" }).click();
  const refused = await confirmPurge(page, "Vider la liste des catégories", PASSWORD);
  await expect(refused.getByText("Vidage impossible")).toBeVisible();
  await expect(refused.getByText(/équipement\(s\) y sont encore rattaché/)).toBeVisible();
  await refused.getByRole("button", { name: "Annuler" }).click();

  // 2. Mot de passe faux sur les équipements : rien n'est supprimé.
  await page.goto("/equipements");
  await page.getByRole("button", { name: "Vider la liste" }).click();
  const wrong = await confirmPurge(page, "Vider la liste des équipements", "mauvais-mot-de-passe");
  await expect(wrong.getByText("Mot de passe incorrect.")).toBeVisible();
  await wrong.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("table")).toBeVisible();

  // 3. Mot de passe correct : les équipements sont vidés, puis les catégories.
  await page.getByRole("button", { name: "Vider la liste" }).click();
  await confirmPurge(page, "Vider la liste des équipements", PASSWORD);
  await expect(page.getByText(/équipements? supprimés?/)).toBeVisible();
  await expect(page.getByText("Aucun équipement").first()).toBeVisible();

  await page.goto("/categories");
  await page.getByRole("button", { name: "Vider la liste" }).click();
  await confirmPurge(page, "Vider la liste des catégories", PASSWORD);
  await expect(page.getByText(/catégories supprimées/)).toBeVisible();
});
