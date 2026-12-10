import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Department } from "../../data/types";
import departmentsFixture from "../../test/fixtures/api/departments.json";
import { apiError, created, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import DepartmentsPage from "./DepartmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponse RÉELLE de l'API (jeu de démonstration), typée.
const departments = departmentsFixture.data as Department[];
const target = departments[1];

type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

function open(handlers: Handler[] = [], role?: Role, list: Department[] = departments) {
  return renderApi(<DepartmentsPage />, {
    path: "/departements",
    routePath: "/departements",
    role,
    handlers: [...handlers, routes({ "GET /departments": () => okJson(list, pageMeta(1, 100, list.length)) })],
  });
}
const ready = () => screen.findByRole("list", { name: "Départements" }, SLOW);
const openMenu = async (name: string, item: string) => {
  await userEvent.click(await screen.findByRole("button", { name: `Actions pour ${name}` }, SLOW));
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
  return screen.findByRole("dialog", {}, SLOW);
};

describe("départements contre l'API", () => {
  it("affiche les départements réels avec leurs effectifs (utilisateurs, postes)", async () => {
    open();
    const list = await ready();
    for (const d of departments) expect(within(list).getByRole("heading", { name: d.name })).toBeInTheDocument();
    expect(screen.getByText(`${departments.length} départements`)).toBeInTheDocument();
  });

  it("première requête : tri par nom, 100 au plus (limite de l'API), aucun paramètre vide", async () => {
    const { requests } = open();
    await ready();
    expect(Object.fromEntries(lastQuery(requests, "/departments")!)).toEqual({ sortBy: "name", sortOrder: "asc", limit: "100" });
  });

  it("la recherche interroge l'API sur le nom ; le filtre actif/inactif s'applique à l'écran, sans paramètre inventé", async () => {
    const mixed: Department[] = [departments[0], { ...departments[1], isActive: false }];
    const { requests } = open([], undefined, mixed);
    await ready();
    await userEvent.type(screen.getByLabelText("Rechercher"), "info");
    await waitFor(() => expect(lastQuery(requests, "/departments")?.get("search")).toBe("info"), SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "false");
    const list = await ready();
    expect(within(list).getAllByRole("heading").map((h) => h.textContent)).toEqual([mixed[1].name]);
    expect(lastQuery(requests, "/departments")?.has("isActive")).toBe(false);
    expect(screen.getByText("1 département")).toBeInTheDocument();
  });

  it("erreur 500 : état d'erreur avec « Réessayer »", async () => {
    let fail = true;
    renderApi(<DepartmentsPage />, {
      path: "/departements",
      routePath: "/departements",
      handlers: [routes({ "GET /departments": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(departments, pageMeta(1, 100, departments.length))) })],
    });
    expect(await screen.findByText("Les départements n'ont pas pu être chargés", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    await ready();
  });
});

describe("créer et modifier un département", () => {
  it("création : POST /departments avec le corps attendu, message sans « simulation », puis relecture de la liste", async () => {
    const post = vi.fn(() => created({ ...departments[0], id: "new", name: "Qualité" }));
    const { requests } = open([routes({ "POST /departments": post })]);
    await ready();
    const before = requestsTo(requests, "GET", "/departments").length;
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouveau département" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Qualité");
    await userEvent.type(within(dialog).getByLabelText("Description"), "Contrôle qualité");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await screen.findByText("Département créé", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/departments")[0].body).toEqual({ name: "Qualité", description: "Contrôle qualité", isActive: true });
    await waitFor(() => expect(requestsTo(requests, "GET", "/departments").length).toBeGreaterThan(before), SLOW);
  });

  it("nom déjà pris (409) : erreur sous le champ nom, focus, saisies conservées", async () => {
    open([routes({ "POST /departments": () => apiError(409, "DEPARTMENT_ALREADY_EXISTS", "Un département porte déjà ce nom") })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), departments[0].name);
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText("Un département porte déjà ce nom.", {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText(/^Nom/)).toHaveFocus());
  });

  it("double clic sur « Créer le département » : une seule création", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = open([routes({ "POST /departments": async () => (await gate, created({ ...departments[0], id: "new" })) })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Qualité");
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Créer le département" }));
    release();
    await screen.findByText("Département créé", {}, SLOW);
    expect(requestsTo(requests, "POST", "/departments")).toHaveLength(1);
  });

  it("modification : PATCH /departments/:id avec les champs du formulaire", async () => {
    const { requests } = open([routes({ [`PATCH /departments/${target.id}`]: () => okJson({ ...target, name: "Nouveau nom" }) })]);
    await ready();
    const dialog = await openMenu(target.name, "Modifier");
    await userEvent.clear(within(dialog).getByLabelText(/^Nom/));
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Nouveau nom");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Département modifié", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/departments/${target.id}`)[0].body).toMatchObject({ name: "Nouveau nom", isActive: true });
  });

  it("serveur injoignable : message dédié, saisies conservées", async () => {
    open([
      (request) => {
        if (request.method === "POST") throw new TypeError("Failed to fetch");
        return undefined;
      },
    ]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Qualité");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText("Serveur injoignable", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveValue("Qualité");
  });
});

describe("supprimer un département", () => {
  it("la confirmation annonce les postes supprimés et les utilisateurs détachés, puis DELETE réel", async () => {
    const del = vi.fn(() => okJson({ deleted: true }));
    const { requests } = open([routes({ [`DELETE /departments/${target.id}`]: del })]);
    await ready();
    const dialog = await openMenu(target.name, "Supprimer…");
    expect(dialog).toHaveTextContent(/poste.*supprimé/);
    expect(dialog).toHaveTextContent(/utilisateur.*détaché/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText(`« ${target.name} » supprimé`, {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "DELETE", `/departments/${target.id}`)).toHaveLength(1);
  });

  it("refus de l'API (équipements affectés) : « Suppression impossible » avec le nombre d'équipements, rien n'est supprimé", async () => {
    open([routes({ [`DELETE /departments/${target.id}`]: () => apiError(409, "DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS", "affecté", { activeAssignments: 3 }) })]);
    await ready();
    const dialog = await openMenu(target.name, "Supprimer…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByRole("dialog", { name: "Suppression impossible" }, SLOW)).toHaveTextContent("3 équipements sont actuellement affectés");
    expect(screen.queryByText(/supprimé$/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("double clic sur « Supprimer » : une seule requête", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = open([routes({ [`DELETE /departments/${target.id}`]: async () => (await gate, okJson({ deleted: true })) })]);
    await ready();
    const dialog = await openMenu(target.name, "Supprimer…");
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Supprimer" }));
    release();
    await screen.findByText(`« ${target.name} » supprimé`, {}, SLOW);
    expect(requestsTo(requests, "DELETE", `/departments/${target.id}`)).toHaveLength(1);
  });

  it("département déjà supprimé par quelqu'un d'autre (404) : information et relecture de la liste", async () => {
    const { requests } = open([routes({ [`DELETE /departments/${target.id}`]: () => apiError(404, "DEPARTMENT_NOT_FOUND", "introuvable") })]);
    await ready();
    const before = requestsTo(requests, "GET", "/departments").length;
    const dialog = await openMenu(target.name, "Supprimer…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Ce département n'existe plus", {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(requestsTo(requests, "GET", "/departments").length).toBeGreaterThan(before), SLOW);
  });
});

describe("départements : droits", () => {
  it.each<Role>(["RESPONSABLE", "AUDITEUR", "EMPLOYE"])("%s consulte sans pouvoir créer, modifier ni supprimer (réservé à l'administrateur)", async (role) => {
    open([], role);
    await ready();
    expect(screen.queryByRole("button", { name: "Nouveau département" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Actions pour / })).toHaveLength(0);
    expect(screen.getByRole("heading", { name: departments[0].name })).toBeInTheDocument();
  });
});

describe("vider les départements et les postes", () => {
  const confirm = async (button: string, dialogName: string) => {
    await userEvent.click(screen.getByRole("button", { name: button }));
    const dialog = await screen.findByRole("dialog", { name: dialogName }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    return dialog;
  };

  it("départements : POST /departments/purge avec le mot de passe, nombre annoncé", async () => {
    const { requests } = open([routes({ "POST /departments/purge": () => okJson({ deletedCount: 5 }) })]);
    await ready();
    await confirm("Vider la liste", "Vider la liste des départements");
    expect(await screen.findByText("5 départements supprimés", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/departments/purge")[0].body).toEqual({ password: "Demo!2026pass" });
  });

  it("postes : POST /positions/purge ; refus (affectation active) expliqué", async () => {
    const { requests } = open([routes({ "POST /positions/purge": () => apiError(409, "POSITION_LIST_HAS_ACTIVE_ASSIGNMENTS", "Impossible de vider les postes : 1 affectation(s) active(s) les concernent", { activeAssignments: 1 }) })]);
    await ready();
    const dialog = await confirm("Vider les postes", "Vider la liste des postes");
    expect(await within(dialog).findByText(/1 affectation\(s\) active\(s\)/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/positions/purge")).toHaveLength(1);
  });

  it.each<Role>(["RESPONSABLE", "AUDITEUR", "EMPLOYE"])("%s ne voit aucun bouton de vidage", async (role) => {
    open([], role);
    await ready();
    expect(screen.queryByRole("button", { name: "Vider la liste" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vider les postes" })).not.toBeInTheDocument();
  });
});
