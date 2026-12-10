import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveAssignmentSummary, Assignment, Department, Equipment, Position, User } from "../../data/types";
import activeFixture from "../../test/fixtures/api/assignments-active.json";
import summaryFixture from "../../test/fixtures/api/assignments-active-summary.json";
import availableFixture from "../../test/fixtures/api/equipments-available.json";
import departmentsFixture from "../../test/fixtures/api/departments.json";
import lookupFixture from "../../test/fixtures/api/equipments-lookup.json";
import positionsFixture from "../../test/fixtures/api/positions.json";
import returnedFixture from "../../test/fixtures/api/assignments-returned.json";
import usersFixture from "../../test/fixtures/api/users-active.json";
import { apiError, created, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import AssignmentsPage from "./AssignmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration), typées.
const active = activeFixture.data as Assignment[];
const returned = returnedFixture.data as Assignment[];
const summary = summaryFixture.data as ActiveAssignmentSummary[];
const users = usersFixture.data as User[];
const departments = departmentsFixture.data as Department[];
const positions = positionsFixture.data as Position[];
const available = availableFixture.data as Equipment[];
const looked = lookupFixture.data as Equipment[];

const DAY = 86_400_000;

function backend(extra: Handler[] = []): Handler[] {
  return [
    ...extra,
    routes({
      "GET /assignments": (r) =>
        r.query.get("status") === "RETURNED" ? okJson(returned, pageMeta(1, 20, returned.length)) : okJson(active, pageMeta(1, 20, 17)),
      "GET /assignments/active-summary": () => okJson(summary),
      "GET /equipments": () => okJson(available, pageMeta(1, 100, available.length)),
      "GET /users": () => okJson(users, pageMeta(1, 100, users.length)),
      "GET /departments": () => okJson(departments, pageMeta(1, 100, departments.length)),
      "GET /positions": () => okJson(positions, pageMeta(1, 100, positions.length)),
      "POST /equipments/lookup": () => okJson(looked),
    }),
  ];
}

function open(options: { handlers?: Handler[]; role?: "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE"; path?: Parameters<typeof renderApi>[1] extends infer O ? (O extends { path?: infer P } ? P : never) : never } = {}) {
  return renderApi(<AssignmentsPage />, { path: options.path ?? "/affectations", routePath: "/affectations", handlers: backend(options.handlers), role: options.role });
}
const listReady = () => screen.findByRole("table", { name: "Liste des affectations" }, SLOW);

describe("liste des affectations contre l'API", () => {
  it("affiche les affectations en cours renvoyées par l'API, avec bénéficiaire et numéro de série", async () => {
    open();
    const table = await listReady();
    for (const a of active) {
      expect(within(table).getAllByText(a.serialNumber!).length).toBeGreaterThan(0);
      expect(within(table).getAllByText(a.assigneeName!).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("17 affectations")).toBeInTheDocument();
  });

  it("première requête : onglet « En cours », tri par date d'affectation décroissante, 20 par page", async () => {
    const { requests } = open();
    await listReady();
    const q = lastQuery(requests, "/assignments")!;
    expect(Object.fromEntries(q)).toEqual({ status: "ACTIVE", sortBy: "assignedAt", sortOrder: "desc", page: "1", limit: "20" });
  });

  it("les onglets demandent le bon statut à l'API ; « Toutes » n'en envoie aucun", async () => {
    const { requests } = open();
    await listReady();
    await userEvent.click(screen.getByRole("tab", { name: "Retournées" }));
    await waitFor(() => expect(lastQuery(requests, "/assignments")?.get("status")).toBe("RETURNED"), SLOW);
    await userEvent.click(screen.getByRole("tab", { name: "Toutes" }));
    await waitFor(() => expect(lastQuery(requests, "/assignments")?.has("status")).toBe(false), SLOW);
  });

  it("la recherche textuelle est retirée : l'API ne sait pas chercher dans les affectations", async () => {
    open();
    await listReady();
    expect(screen.queryByRole("search", { name: "Rechercher une affectation" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Rechercher")).not.toBeInTheDocument();
  });

  it("les indicateurs viennent du résumé des affectations en cours : total, retards, retours sous 7 jours", async () => {
    const now = Date.now();
    const crafted: ActiveAssignmentSummary[] = [
      { ...summary[0], expectedReturnAt: new Date(now - 3 * DAY).toISOString() }, // en retard
      { ...summary[1], expectedReturnAt: new Date(now - 10 * DAY).toISOString() }, // en retard
      { ...summary[2], expectedReturnAt: new Date(now + 3 * DAY).toISOString() }, // sous 7 jours
      { ...summary[3], expectedReturnAt: new Date(now + 30 * DAY).toISOString() }, // plus tard
      { ...summary[4], expectedReturnAt: null },
    ];
    const { requests } = open({ handlers: [routes({ "GET /assignments/active-summary": () => okJson(crafted) })] });
    await listReady();
    const figures = await screen.findByRole("region", { name: "Indicateurs" }, SLOW);
    await waitFor(() => expect(within(figures).getByText("5")).toBeInTheDocument(), SLOW);
    expect(within(figures).getByText("Retours en retard").parentElement).toHaveTextContent("2");
    expect(within(figures).getByText("À rendre sous 7 jours").parentElement).toHaveTextContent("1");
    expect(requestsTo(requests, "GET", "/assignments/active-summary")).toHaveLength(1);
  });

  it("la pagination demande la page suivante à l'API", async () => {
    const { requests } = open({ handlers: [routes({ "GET /assignments": () => okJson(active, pageMeta(1, 20, 41)) })] });
    await listReady();
    await userEvent.click(screen.getByRole("button", { name: /Page suivante|Suivant/ }));
    await waitFor(() => expect(lastQuery(requests, "/assignments")?.get("page")).toBe("2"), SLOW);
  });

  it("erreur 500 : état d'erreur avec « Réessayer »", async () => {
    let fail = true;
    open({ handlers: [routes({ "GET /assignments": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(active, pageMeta(1, 20, 17))) })] });
    expect(await screen.findByText("La liste des affectations n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    await listReady();
  });

  it("aucune affectation en cours : message et invitation à affecter", async () => {
    open({ handlers: [routes({ "GET /assignments": () => okJson([], pageMeta(1, 20, 0)), "GET /assignments/active-summary": () => okJson([]) })] });
    expect(await screen.findByText("Aucune affectation en cours", {}, SLOW)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Nouvelle affectation" }).length).toBeGreaterThan(0);
  });

  it("un employé consulte sans pouvoir affecter, retourner ni transférer", async () => {
    open({ role: "EMPLOYE" });
    await listReady();
    expect(screen.queryByRole("button", { name: "Nouvelle affectation" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Actions pour / })).toHaveLength(0);
  });
});

describe("affecter contre l'API", () => {
  async function openAssign(handlers: Handler[] = []) {
    const utils = open({ handlers });
    await listReady();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle affectation" }, SLOW);
    await waitFor(() => expect(within(dialog).getByRole("option", { name: new RegExp(available[0].name) })).toBeInTheDocument(), SLOW);
    return { ...utils, dialog };
  }
  const fillAssign = async (dialog: HTMLElement) => {
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Équipement/), available[0].id);
    await waitFor(() => expect(within(dialog).getByRole("option", { name: new RegExp(users[0].lastName) })).toBeInTheDocument(), SLOW);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Utilisateur/), users[0].id);
  };

  it("les équipements disponibles et les bénéficiaires viennent de l'API", async () => {
    const { requests, dialog } = await openAssign();
    const query = lastQuery(requests, "/equipments")!;
    expect(Object.fromEntries(query)).toMatchObject({ status: "AVAILABLE", sortBy: "name", sortOrder: "asc", limit: "100" });
    expect(lastQuery(requests, "/users")?.get("isActive")).toBe("true");
    await waitFor(() => expect(within(dialog).getByRole("option", { name: new RegExp(users[0].lastName) })).toBeInTheDocument(), SLOW);
  });

  it("POST /assignments/bulk avec le corps attendu, message sans « simulation », puis relecture de la liste", async () => {
    const post = vi.fn(() => created([{ id: "new" }]));
    const { requests, dialog } = await openAssign([routes({ "POST /assignments/bulk": post })]);
    await fillAssign(dialog);
    await userEvent.type(within(dialog).getByLabelText("État à la remise"), "Neuf");
    const before = requestsTo(requests, "GET", "/assignments").length;
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await screen.findByText("Équipement affecté", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/assignments/bulk")[0].body).toEqual({
      equipmentIds: [available[0].id],
      assigneeType: "USER",
      assigneeId: users[0].id,
      expectedReturnAt: null,
      conditionOnAssign: "Neuf",
      notes: null,
    });
    await waitFor(() => expect(requestsTo(requests, "GET", "/assignments").length).toBeGreaterThan(before), SLOW);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("double clic sur « Affecter » : une seule affectation", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests, dialog } = await openAssign([routes({ "POST /assignments/bulk": async () => (await gate, created([])) })]);
    await fillAssign(dialog);
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Affecter" }));
    release();
    await screen.findByText("Équipement affecté", {}, SLOW);
    expect(requestsTo(requests, "POST", "/assignments/bulk")).toHaveLength(1);
  });

  it("affectation refusée (équipement devenu indisponible) : message détaillé, rien n'est modifié, la boîte reste ouverte", async () => {
    const { dialog } = await openAssign([
      routes({
        "POST /assignments/bulk": () =>
          apiError(409, "BULK_ASSIGNMENT_REFUSED", "Affectation groupée refusée", {
            refused: [{ equipmentId: available[0].id, code: "EQUIPMENT_NOT_AVAILABLE", message: `Équipement « ${available[0].name} » indisponible (statut ASSIGNED)` }],
          }),
      }),
    ]);
    await fillAssign(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await within(dialog).findByText("Affectation refusée : aucun équipement n'a été modifié", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText(new RegExp(`Équipement « ${available[0].name} » indisponible`))).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Nouvelle affectation" })).toBeInTheDocument();
  });

  it("bénéficiaire devenu inactif : erreur sous le champ du bénéficiaire", async () => {
    const { dialog } = await openAssign([routes({ "POST /assignments/bulk": () => apiError(409, "BENEFICIARY_INACTIVE", "Le bénéficiaire est inactif") })]);
    await fillAssign(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await within(dialog).findByText("Ce bénéficiaire est inactif : choisissez-en un autre.", {}, SLOW)).toBeInTheDocument();
  });

  it("serveur injoignable : message dédié, saisies conservées", async () => {
    const { dialog } = await openAssign([
      (request) => {
        if (request.method === "POST") throw new TypeError("Failed to fetch");
        return undefined;
      },
    ]);
    await fillAssign(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await within(dialog).findByText("Serveur injoignable", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Utilisateur/)).toHaveValue(users[0].id);
  });

  it("listes en échec : alerte avec « Réessayer »", async () => {
    let fail = true;
    open({ handlers: [routes({ "GET /users": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(users, pageMeta(1, 100, users.length))) })] });
    await listReady();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    expect(await within(dialog).findByText("Les listes n'ont pas pu être chargées", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(within(dialog).getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(within(dialog).queryByText("Les listes n'ont pas pu être chargées")).not.toBeInTheDocument(), SLOW);
  });
});

describe("retourner et transférer contre l'API", () => {
  const target = active[0];
  async function openRowAction(action: "Retourner" | "Transférer", handlers: Handler[] = []) {
    const utils = open({ handlers });
    await listReady();
    const triggers = await screen.findAllByRole("button", { name: `Actions pour ${target.equipmentName}` }, SLOW);
    await userEvent.click(triggers[0]);
    await userEvent.click(screen.getByRole("menuitem", { name: action }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    return { ...utils, dialog };
  }

  it("retour : POST /assignments/:id/return avec l'état choisi, message sans « simulation »", async () => {
    const post = vi.fn(() => okJson({ id: target.id }));
    const { requests, dialog } = await openRowAction("Retourner", [routes({ [`POST /assignments/${target.id}/return`]: post })]);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^État au retour/), "DAMAGED");
    await userEvent.type(within(dialog).getByLabelText("Notes"), "Écran fissuré");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer le retour" }));
    expect(await screen.findByText("Retour enregistré", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/assignments/${target.id}/return`)[0].body).toEqual({ condition: "DAMAGED", notes: "Écran fissuré" });
  });

  it("retour déjà enregistré par quelqu'un d'autre : explication dans la boîte", async () => {
    const { dialog } = await openRowAction("Retourner", [routes({ [`POST /assignments/${target.id}/return`]: () => apiError(409, "ASSIGNMENT_ALREADY_RETURNED", "déjà retourné") })]);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^État au retour/), "GOOD");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer le retour" }));
    expect(await within(dialog).findByText("Ce retour est déjà enregistré", {}, SLOW)).toBeInTheDocument();
  });

  it("transfert : POST /assignments/:id/transfer vers l'utilisateur choisi, avec le motif", async () => {
    const other = users.find((u) => u.id !== target.assigneeId)!;
    const post = vi.fn(() => created({ id: "t" }));
    const { requests, dialog } = await openRowAction("Transférer", [routes({ [`POST /assignments/${target.id}/transfer`]: post })]);
    await waitFor(() => expect(within(dialog).getByRole("option", { name: new RegExp(other.lastName) })).toBeInTheDocument(), SLOW);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Nouvel utilisateur/), other.id);
    await userEvent.type(within(dialog).getByLabelText("Motif"), "Changement de service");
    await userEvent.click(within(dialog).getByRole("button", { name: "Transférer" }));
    expect(await screen.findByText(new RegExp(`Transféré à ${other.firstName}`), {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/assignments/${target.id}/transfer`)[0].body).toEqual({ toUserId: other.id, reason: "Changement de service" });
  });

  it("affectation plus active au moment du transfert : explication, pas d'erreur technique", async () => {
    const other = users.find((u) => u.id !== target.assigneeId)!;
    const { dialog } = await openRowAction("Transférer", [routes({ [`POST /assignments/${target.id}/transfer`]: () => apiError(409, "ASSIGNMENT_NOT_ACTIVE", "x") })]);
    await waitFor(() => expect(within(dialog).getByRole("option", { name: new RegExp(other.lastName) })).toBeInTheDocument(), SLOW);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Nouvel utilisateur/), other.id);
    await userEvent.click(within(dialog).getByRole("button", { name: "Transférer" }));
    expect(await within(dialog).findByText("Cette affectation n'est plus active", {}, SLOW)).toBeInTheDocument();
  });
});

describe("arrivée depuis une fiche d'équipement", () => {
  it("« Retourner » : l'affectation en cours de l'équipement est lue à l'API puis la boîte de retour s'ouvre", async () => {
    const eq = active[0];
    const { requests } = open({
      path: { pathname: "/affectations", state: { equipmentId: eq.equipmentId, action: "return" } },
      handlers: [routes({ "GET /assignments": (r) => (r.query.get("equipmentId") ? okJson([eq], pageMeta(1, 1, 1)) : okJson(active, pageMeta(1, 20, 17))) })],
    });
    const dialog = await screen.findByRole("dialog", { name: "Retourner l'équipement" }, SLOW);
    expect(dialog).toHaveTextContent(eq.equipmentName!);
    const q = requests.find((r) => r.path === "/assignments" && r.query.get("equipmentId"))!.query;
    expect(Object.fromEntries(q)).toEqual({ equipmentId: eq.equipmentId, status: "ACTIVE", limit: "1" });
  });

  it("l'équipement n'est plus affecté : message, aucune boîte ouverte", async () => {
    open({
      path: { pathname: "/affectations", state: { equipmentId: active[0].equipmentId, action: "return" } },
      handlers: [routes({ "GET /assignments": (r) => (r.query.get("equipmentId") ? okJson([], pageMeta(1, 1, 0)) : okJson(active, pageMeta(1, 20, 17))) })],
    });
    expect(await screen.findByText("Cet équipement n'est plus affecté", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sélection depuis la liste : les équipements présélectionnés sont retrouvés par POST /equipments/lookup", async () => {
    const { requests } = open({ path: { pathname: "/affectations", state: { equipmentIds: looked.map((e) => e.id) } } });
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle affectation" }, SLOW);
    for (const e of looked) expect(await within(dialog).findByText(e.name, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments/lookup")[0].body).toEqual({ ids: looked.map((e) => e.id) });
  });
});
