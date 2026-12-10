import { expect, test, type Page } from "@playwright/test";

/**
 * Parcours contre l'API RÉELLE (base de test remise à zéro avec le jeu de démonstration). Les tests s'enchaînent dans l'ordre :
 * la création d'un équipement sert à l'affectation, puis au retour.
 */
const PASSWORD = "Demo!2026pass";
const SERIAL = `E2E-${Date.now().toString(36).toUpperCase()}`;
const NAME = `Portable E2E ${SERIAL}`;

async function login(page: Page, email: string, password = PASSWORD, { expectSuccess = true } = {}) {
  await page.goto("/connexion");
  await page.getByLabel(/^Adresse e-mail/).fill(email);
  await page.getByLabel(/^Mot de passe/).fill(password);
  // « Rester connecté » conserve la session au rechargement (les tests naviguent par adresse).
  await page.getByLabel("Rester connecté sur cet appareil").check();
  await page.getByRole("button", { name: "Se connecter" }).click();
  // Attendre la fin de la connexion : naviguer trop tôt l'annulerait.
  if (expectSuccess) await expect(page).not.toHaveURL(/\/connexion/);
}

test("identifiants faux : message d'erreur, on reste sur la connexion", async ({ page }) => {
  await login(page, "admin@demo.local", "Mauvais!2026pass", { expectSuccess: false });
  await expect(page.getByText("E-mail ou mot de passe incorrect.")).toBeVisible();
  await expect(page).toHaveURL(/\/connexion/);
});

test("l'administrateur se connecte et voit la liste réelle du parc", async ({ page }) => {
  await login(page, "admin@demo.local");
  await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
  await page.goto("/equipements");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("table").getByRole("row").nth(1)).toBeVisible();
  // Rechargement : la session est conservée.
  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
});

test("création d'un équipement, visible dans la liste ; numéro de série en doublon refusé sous le champ", async ({ page }) => {
  await login(page, "admin@demo.local");
  const fill = async () => {
    await page.goto("/equipements/nouveau");
    await page.getByLabel(/^Nom/).fill(NAME);
    await page.getByLabel(/^Numéro de série/).fill(SERIAL);
    await page.getByLabel(/^Catégorie/).selectOption({ index: 1 });
    await page.getByRole("button", { name: "Créer l'équipement" }).click();
  };
  await fill();
  await expect(page.getByText(NAME).first()).toBeVisible();
  await page.goto("/equipements");
  await page.getByLabel("Rechercher").fill(SERIAL);
  await expect(page.getByRole("table").getByRole("button", { name: NAME, exact: true })).toBeVisible();
  await fill();
  await expect(page.getByText(/déjà|existe/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/equipements\/nouveau/);
});

test("affectation puis retour de l'équipement créé", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.goto("/affectations");
  await page.getByRole("button", { name: "Nouvelle affectation" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nouvelle affectation" });
  await expect(dialog.getByRole("option", { name: new RegExp(NAME) })).toBeAttached();
  await dialog.getByLabel(/^Équipement/).selectOption({ label: (await dialog.getByRole("option", { name: new RegExp(NAME) }).textContent())!.trim() });
  await expect(dialog.getByLabel(/^Utilisateur/).locator("option").nth(1)).toBeAttached();
  await dialog.getByLabel(/^Utilisateur/).selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Affecter" }).click();
  await expect(page.getByText("Équipement affecté")).toBeVisible();

  await page.getByRole("button", { name: `Actions pour ${NAME}` }).first().click();
  await page.getByRole("menuitem", { name: "Retourner" }).click();
  const retour = page.getByRole("dialog");
  await retour.getByLabel(/^État au retour/).selectOption("GOOD");
  await retour.getByRole("button", { name: "Enregistrer le retour" }).click();
  await expect(page.getByText("Retour enregistré")).toBeVisible();
});

test("déconnexion : retour à la connexion et session fermée", async ({ page }) => {
  await login(page, "admin@demo.local");
  await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
  await page.getByRole("button", { name: "Menu du compte" }).click();
  await page.getByRole("menuitem", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await page.goto("/equipements");
  await expect(page).toHaveURL(/\/connexion/);
});

test("un employé qui ouvre une route réservée ou inconnue voit la page introuvable", async ({ page }) => {
  await login(page, "employe@demo.local");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const path of ["/utilisateurs", "/audit", "/route-inexistante"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible();
  }
});
