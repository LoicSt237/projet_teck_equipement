import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Department, User } from "../../data/types";
import departmentsFixture from "../../test/fixtures/api/departments.json";
import usersFixture from "../../test/fixtures/api/users-active.json";
import { apiError, created, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import UsersPage from "./UsersPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration), typées.
const users = usersFixture.data as unknown as User[];
const departments = departmentsFixture.data as Department[];
const employee = users.find((u) => u.email === "employe@demo.local")!;
const admin = users.find((u) => u.role === "ADMIN")!;
const name = (u: User) => `${u.firstName} ${u.lastName}`;

type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

function open(handlers: Handler[] = [], role?: Role, list: User[] = users) {
  return renderApi(<UsersPage />, {
    path: "/utilisateurs",
    routePath: "/utilisateurs",
    role,
    handlers: [
      ...handlers,
      routes({
        "GET /users": () => okJson(list, pageMeta(1, 100, list.length)),
        "GET /departments": () => okJson(departments, pageMeta(1, 100, departments.length)),
        "GET /positions": () => okJson([], pageMeta(1, 100, 0)),
        "GET /assignments": () => okJson([], pageMeta(1, 1, 0)),
      }),
    ],
  });
}
const ready = () => screen.findByText(employee.email, {}, SLOW);
const openMenu = async (user: User, item: string) => {
  await userEvent.click(await screen.findByRole("button", { name: `Actions pour ${name(user)}` }, SLOW));
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
  return screen.findByRole("dialog", {}, SLOW);
};

describe("utilisateurs contre l'API", () => {
  it("affiche les comptes réels", async () => {
    open();
    await ready();
    expect(screen.getByText(admin.email)).toBeInTheDocument();
  });

  it("la recherche interroge l'API", async () => {
    const { requests } = open();
    await ready();
    await userEvent.type(screen.getByLabelText("Rechercher"), "konat");
    await waitFor(() => expect(lastQuery(requests, "/users")?.get("search")).toBe("konat"), SLOW);
  });

  it("erreur 500 : état d'erreur", async () => {
    renderApi(<UsersPage />, {
      path: "/utilisateurs",
      routePath: "/utilisateurs",
      handlers: [routes({ "GET /users": () => apiError(500, "INTERNAL_ERROR", "x") })],
    });
    expect(await screen.findByText(/n'ont pas pu être chargés/, {}, SLOW)).toBeInTheDocument();
  });
});

describe("créer un utilisateur", () => {
  it("POST /users avec le corps attendu, sans « simulation »", async () => {
    const post = vi.fn(() => created({ ...employee, id: "new" }));
    const { requests } = open([routes({ "POST /users": post })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvel utilisateur" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvel utilisateur" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Prénom/), "Nina");
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Bah");
    await userEvent.type(within(dialog).getByLabelText(/^Adresse e-mail/), "nina@demo.local");
    await userEvent.type(within(dialog).getByLabelText(/^Mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    expect(await screen.findByText("Utilisateur créé", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/users")[0].body).toMatchObject({ email: "nina@demo.local", firstName: "Nina", lastName: "Bah", password: "Demo!2026pass", departmentId: null, positionId: null });
  });

  it("e-mail déjà utilisé (409) : erreur sous le champ, saisies conservées", async () => {
    open([routes({ "POST /users": () => apiError(409, "EMAIL_ALREADY_USED", "pris") })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvel utilisateur" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Prénom/), "Nina");
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Bah");
    await userEvent.type(within(dialog).getByLabelText(/^Adresse e-mail/), employee.email);
    await userEvent.type(within(dialog).getByLabelText(/^Mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    expect(await within(dialog).findByText("Cet e-mail est déjà utilisé.", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Prénom/)).toHaveValue("Nina");
  });
});

describe("rôle, désactivation, réactivation", () => {
  it("changer le rôle : PATCH /users/:id/role", async () => {
    const { requests } = open([routes({ [`PATCH /users/${employee.id}/role`]: () => okJson({ ...employee, role: "RESPONSABLE" }) })]);
    await ready();
    const dialog = await openMenu(employee, "Modifier le rôle");
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Rôle/), "RESPONSABLE");
    await userEvent.click(within(dialog).getByRole("button", { name: /Enregistrer|Modifier/ }));
    await waitFor(() => expect(requestsTo(requests, "PATCH", `/users/${employee.id}/role`)).toHaveLength(1), SLOW);
    expect(requestsTo(requests, "PATCH", `/users/${employee.id}/role`)[0].body).toEqual({ role: "RESPONSABLE" });
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("désactiver : POST /users/:id/deactivate, avec l'information (non bloquante) sur le matériel détenu", async () => {
    const { requests } = open([
      routes({
        "GET /assignments": () => okJson([], pageMeta(1, 1, 2)),
        [`POST /users/${employee.id}/deactivate`]: () => okJson({ ...employee, isActive: false }),
      }),
    ]);
    await ready();
    const dialog = await openMenu(employee, "Désactiver…");
    await waitFor(() => expect(dialog).toHaveTextContent(/2 équipements restent affectés/), SLOW);
    await userEvent.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(await screen.findByText(`${name(employee)} désactivé`, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/users/${employee.id}/deactivate`)).toHaveLength(1);
  });

  it("dernier administrateur (409 LAST_ADMIN_PROTECTED) : « Désactivation impossible », rien n'est modifié", async () => {
    open([routes({ [`POST /users/${admin.id}/deactivate`]: () => apiError(409, "LAST_ADMIN_PROTECTED", "dernier") })]);
    await ready();
    const dialog = await openMenu(admin, "Désactiver…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(await screen.findByRole("dialog", { name: "Désactivation impossible" }, SLOW)).toHaveTextContent(/dernier administrateur/);
    await userEvent.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("double clic sur « Désactiver » : une seule requête", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = open([routes({ [`POST /users/${employee.id}/deactivate`]: async () => (await gate, okJson({ ...employee, isActive: false })) })]);
    await ready();
    const dialog = await openMenu(employee, "Désactiver…");
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Désactiver" }));
    release();
    await screen.findByText(`${name(employee)} désactivé`, {}, SLOW);
    expect(requestsTo(requests, "POST", `/users/${employee.id}/deactivate`)).toHaveLength(1);
  });

  it("réactiver : POST /users/:id/reactivate", async () => {
    const inactive = { ...employee, isActive: false };
    const { requests } = open([routes({ [`POST /users/${employee.id}/reactivate`]: () => okJson(employee) })], undefined, users.map((u) => (u.id === employee.id ? inactive : u)));
    await ready();
    const dialog = await openMenu(inactive, "Réactiver…");
    await userEvent.click(within(dialog).getByRole("button", { name: "Réactiver" }));
    expect(await screen.findByText(`${name(employee)} réactivé`, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/users/${employee.id}/reactivate`)).toHaveLength(1);
  });
});

describe("utilisateurs : droits", () => {
  it.each<Role>(["RESPONSABLE", "AUDITEUR"])("%s consulte sans créer, modifier le rôle ni désactiver", async (role) => {
    open([], role);
    await ready();
    expect(screen.queryByRole("button", { name: "Nouvel utilisateur" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Actions pour / })).toHaveLength(0);
  });
});

describe("vider la liste des utilisateurs", () => {
  it("l'administrateur confirme avec son mot de passe : POST /users/purge, nombre annoncé, liste relue", async () => {
    const { requests } = open([routes({ "POST /users/purge": () => okJson({ deletedCount: 5 }) })]);
    await ready();
    const before = requestsTo(requests, "GET", "/users").length;
    await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
    const dialog = await screen.findByRole("dialog", { name: "Vider la liste des utilisateurs" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await screen.findByText("5 utilisateurs supprimés", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/users/purge")[0].body).toEqual({ password: "Demo!2026pass" });
    await waitFor(() => expect(requestsTo(requests, "GET", "/users").length).toBeGreaterThan(before), SLOW);
  });

  it("refus (matériel détenu) : le message de l'API est affiché, la liste reste intacte", async () => {
    open([routes({ "POST /users/purge": () => apiError(409, "USER_LIST_HAS_ACTIVE_ASSIGNMENTS", "Impossible de vider les utilisateurs : 2 affectation(s) active(s) les concernent", { activeAssignments: 2 }) })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await within(dialog).findByText(/2 affectation\(s\) active\(s\)/, {}, SLOW)).toBeInTheDocument();
  });

  it.each<Role>(["RESPONSABLE", "AUDITEUR"])("%s ne voit pas « Vider la liste »", async (role) => {
    open([], role);
    await ready();
    expect(screen.queryByRole("button", { name: "Vider la liste" })).not.toBeInTheDocument();
  });
});
