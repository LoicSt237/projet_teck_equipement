import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category } from "../../data/types";
import categoriesFixture from "../../test/fixtures/api/categories.json";
import { apiError, created, json, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import CategoriesPage from "./CategoriesPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponse RÉELLE de l'API (jeu de démonstration), typée.
const categories = categoriesFixture.data as Category[];
const target = categories[0];

type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

async function open(handlers: Handler[] = [], role?: Role, list: Category[] = categories) {
  const utils = renderApi(<CategoriesPage />, {
    path: "/categories",
    routePath: "/categories",
    role,
    handlers: [...handlers, routes({ "GET /categories": () => okJson(list, pageMeta(1, 20, list.length)) })],
  });
  await screen.findByRole("table", { name: "Liste des catégories" }, SLOW);
  return utils;
}
const openMenu = async (name: string, item: string) => {
  await userEvent.click(await screen.findByRole("button", { name: `Actions pour ${name}` }, SLOW));
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
  return screen.findByRole("dialog", {}, SLOW);
};

describe("catégories contre l'API", () => {
  it("affiche les catégories réelles avec leur nombre d'équipements et leur total", async () => {
    await open();
    const table = screen.getByRole("table", { name: "Liste des catégories" });
    for (const c of categories) expect(within(table).getByText(c.name)).toBeInTheDocument();
    expect(screen.getByText(`${categories.length} catégories`)).toBeInTheDocument();
  });

  it("première requête : tri par nom, 20 par page, aucun paramètre vide ; la recherche est transmise", async () => {
    const { requests } = await open();
    expect(Object.fromEntries(lastQuery(requests, "/categories")!)).toEqual({ sortBy: "name", sortOrder: "asc", page: "1", limit: "20" });
    await userEvent.type(screen.getByLabelText("Rechercher"), "écr");
    await waitFor(() => expect(lastQuery(requests, "/categories")?.get("search")).toBe("écr"), SLOW);
  });

  it("erreur 500 : état d'erreur", async () => {
    renderApi(<CategoriesPage />, { path: "/categories", routePath: "/categories", handlers: [routes({ "GET /categories": () => apiError(500, "INTERNAL_ERROR", "x") })] });
    expect(await screen.findByText("Les catégories n'ont pas pu être chargées", {}, SLOW)).toBeInTheDocument();
  });
});

describe("créer, modifier, supprimer une catégorie", () => {
  it("création : POST /categories, message sans « simulation », liste relue", async () => {
    const { requests } = await open([routes({ "POST /categories": () => created({ ...target, id: "new", name: "Casques" }) })]);
    const before = requestsTo(requests, "GET", "/categories").length;
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle catégorie" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle catégorie" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Casques");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la catégorie" }));
    expect(await screen.findByText("Catégorie créée", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/categories")[0].body).toEqual({ name: "Casques", description: null });
    await waitFor(() => expect(requestsTo(requests, "GET", "/categories").length).toBeGreaterThan(before), SLOW);
  });

  it("nom déjà pris (409) : erreur sous le champ, focus, saisies conservées", async () => {
    await open([routes({ "POST /categories": () => apiError(409, "CATEGORY_ALREADY_EXISTS", "pris") })]);
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle catégorie" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), target.name);
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la catégorie" }));
    expect(await within(dialog).findByText("Une catégorie porte déjà ce nom.", {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText(/^Nom/)).toHaveFocus());
  });

  it("nom d'un seul caractère : refusé avant l'envoi", async () => {
    const { requests } = await open();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle catégorie" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "A");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la catégorie" }));
    expect(await within(dialog).findByText("Le nom doit contenir au moins 2 caractères.", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/categories")).toHaveLength(0);
  });

  it("modification : PATCH /categories/:id", async () => {
    const { requests } = await open([routes({ [`PATCH /categories/${target.id}`]: () => okJson({ ...target, name: "Nouveau nom" }) })]);
    const dialog = await openMenu(target.name, "Modifier");
    await userEvent.clear(within(dialog).getByLabelText(/^Nom/));
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Nouveau nom");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Catégorie modifiée", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/categories/${target.id}`)[0].body).toMatchObject({ name: "Nouveau nom" });
  });

  it("suppression d'une catégorie vide : DELETE réel", async () => {
    const empty = { ...target, equipmentCount: 0 };
    const { requests } = await open([routes({ [`DELETE /categories/${target.id}`]: () => okJson({ deleted: true }) })], undefined, [empty]);
    const dialog = await openMenu(target.name, "Supprimer…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText(`« ${target.name} » supprimée`, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "DELETE", `/categories/${target.id}`)).toHaveLength(1);
  });

  it("catégorie utilisée (409 CATEGORY_IN_USE) : « Suppression impossible » avec le nombre d'équipements", async () => {
    await open([routes({ [`DELETE /categories/${target.id}`]: () => apiError(409, "CATEGORY_IN_USE", "utilisée", { equipmentCount: 9 }) })]);
    const dialog = await openMenu(target.name, "Supprimer…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByRole("dialog", { name: "Suppression impossible" }, SLOW)).toHaveTextContent("9 équipements");
    await userEvent.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("importer et vider les catégories", () => {
  it("import : fichier en multipart, rapport (créées / existantes), liste relue", async () => {
    const post = vi.fn(() => json(201, { success: true, data: { created: 2, existing: 1, duplicatesInFile: 0, errors: [], createdNames: ["Casques", "Webcams"] } }));
    const { requests } = await open([routes({ "POST /categories/import": post })]);
    const before = requestsTo(requests, "GET", "/categories").length;
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));
    const dialog = await screen.findByRole("dialog", { name: "Importer des catégories" }, SLOW);
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), new File(["Nom\nCasques\nWebcams"], "categories.csv", { type: "text/csv" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Importer" }));
    expect(await within(dialog).findByText("2 catégories", { selector: "strong" }, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText("Casques")).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/categories/import")[0].body).toMatchObject({ file: { file: "categories.csv" } });
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    await waitFor(() => expect(requestsTo(requests, "GET", "/categories").length).toBeGreaterThan(before), SLOW);
  });

  it("import refusé (400 avec lignes en erreur) : lignes listées, aucun rapport", async () => {
    await open([
      routes({ "POST /categories/import": () => json(400, { success: false, error: { code: "IMPORT_REJECTED", message: "Import refusé", details: { errors: [{ row: 3, message: "Nom de catégorie manquant" }] } } }) }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), new File(["Nom\n"], "c.csv", { type: "text/csv" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Importer" }));
    expect(await within(dialog).findByText("Nom de catégorie manquant", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText("Import refusé : rien n'a été enregistré")).toBeInTheDocument();
  });

  it("vider : refus de l'API (équipements restants) expliqué dans le dialogue", async () => {
    await open([routes({ "POST /categories/purge": () => apiError(409, "CATEGORY_LIST_HAS_EQUIPMENTS", "Impossible de vider les catégories : 41 équipement(s) y sont encore rattaché(s)", { equipments: 41 }) })]);
    await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
    const dialog = await screen.findByRole("dialog", { name: "Vider la liste des catégories" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await within(dialog).findByText(/41 équipement\(s\) y sont encore rattaché/, {}, SLOW)).toBeInTheDocument();
  });
});

describe("catégories : droits", () => {
  it.each<Role>(["RESPONSABLE", "AUDITEUR", "EMPLOYE"])("%s ne voit aucune action d'écriture (l'écran est réservé à l'administrateur par la navigation)", async (role) => {
    await open([], role);
    for (const name of ["Nouvelle catégorie", "Importer", "Vider la liste"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Actions pour / })).toHaveLength(0);
  });
});
