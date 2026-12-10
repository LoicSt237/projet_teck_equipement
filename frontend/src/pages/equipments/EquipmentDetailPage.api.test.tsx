import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Assignment, Equipment } from "../../data/types";
import assignedAssignments from "../../test/fixtures/api/assignments-of-assigned.json";
import freeAssignments from "../../test/fixtures/api/assignments-of-free.json";
import assignedFixture from "../../test/fixtures/api/equipment-assigned.json";
import freeFixture from "../../test/fixtures/api/equipment-free.json";
import { apiError, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import EquipmentDetailPage from "./EquipmentDetailPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration).
const assigned = assignedFixture.data as Equipment;
const free = freeFixture.data as Equipment;
const assignedHistory = assignedAssignments.data as Assignment[];
const holderName = assignedHistory[0].assigneeName!;

/** Faux serveur pour un équipement : sa fiche, son historique, et les modifications éventuelles. */
function serverFor(equipment: Equipment, history: Assignment[], extra: Handler[] = []): Handler[] {
  return [
    ...extra,
    routes({
      [`GET /equipments/${equipment.id}`]: () => okJson(equipment),
      "GET /assignments": () => okJson(history, pageMeta(1, 100, history.length)),
    }),
  ];
}

function open(equipment: Equipment, history: Assignment[], options: { handlers?: Handler[]; role?: "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE"; path?: string } = {}) {
  return renderApi(<EquipmentDetailPage />, {
    path: options.path ?? `/equipements/${equipment.id}`,
    routePath: "/equipements/:id",
    handlers: serverFor(equipment, history, options.handlers),
    role: options.role,
    extraRoutes: (
      <>
        <Route path="/equipements" element={<p>page liste</p>} />
        <Route path="/equipements/:id/modifier" element={<p>page modifier</p>} />
        <Route path="/affectations" element={<p>page affectations</p>} />
      </>
    ),
  });
}
const heading = () => screen.findByRole("heading", { level: 1 }, SLOW);
const openActions = async (name: string) => userEvent.click(await screen.findByRole("button", { name: `Autres actions pour ${name}` }, SLOW));

describe("fiche d'un équipement contre l'API", () => {
  it("affiche la fiche réelle : identifiant en police à chasse fixe, nom, détenteur tiré de l'historique", async () => {
    const { requests } = open(assigned, assignedHistory);
    expect(await heading()).toHaveTextContent(assigned.name);
    const serial = screen.getAllByText(assigned.serialNumber).find((el) => el.className.includes("font-mono"));
    expect(serial).toBeTruthy();
    expect((await screen.findAllByText(holderName, {}, SLOW)).length).toBeGreaterThan(0);
    expect(requestsTo(requests, "GET", `/equipments/${assigned.id}`)).toHaveLength(1);
  });

  it("l'historique est demandé à l'API pour CET équipement, 100 lignes au plus", async () => {
    const { requests } = open(assigned, assignedHistory);
    await heading();
    await waitFor(() => expect(requestsTo(requests, "GET", "/assignments").length).toBeGreaterThan(0), SLOW);
    const q = requestsTo(requests, "GET", "/assignments")[0].query;
    expect(q.get("equipmentId")).toBe(assigned.id);
    expect(q.get("limit")).toBe("100");
  });

  it("un équipement jamais affecté : aucun détenteur, historique vide", async () => {
    open(free, freeAssignments.data as Assignment[]);
    await heading();
    await userEvent.click(await screen.findByRole("tab", { name: /Affectations/ }));
    expect(await screen.findByText("Aucune affectation", {}, SLOW)).toBeInTheDocument();
  });

  it("équipement inconnu (404) : « Équipement introuvable » avec retour à la liste", async () => {
    renderApi(<EquipmentDetailPage />, {
      path: "/equipements/00000000-0000-4000-8000-000000000000",
      routePath: "/equipements/:id",
      handlers: [() => apiError(404, "EQUIPMENT_NOT_FOUND", "Équipement introuvable")],
    });
    expect(await screen.findByText("Équipement introuvable", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la liste des équipements" })).toBeInTheDocument();
  });

  it("identifiant mal formé dans le lien (400) : aussi « introuvable », pas une erreur technique", async () => {
    renderApi(<EquipmentDetailPage />, {
      path: "/equipements/abc",
      routePath: "/equipements/:id",
      handlers: [() => apiError(400, "VALIDATION_ERROR", "Données invalides", [{ field: "params.id", message: "Identifiant invalide" }])],
    });
    expect(await screen.findByText("Équipement introuvable", {}, SLOW)).toBeInTheDocument();
  });

  it("erreur 500 : « La fiche n'a pas pu être chargée » avec « Réessayer »", async () => {
    let fail = true;
    renderApi(<EquipmentDetailPage />, {
      path: `/equipements/${free.id}`,
      routePath: "/equipements/:id",
      handlers: [
        routes({
          [`GET /equipments/${free.id}`]: () => (fail ? apiError(500, "INTERNAL_ERROR", "boom") : okJson(free)),
          "GET /assignments": () => okJson([], pageMeta(1, 100, 0)),
        }),
      ],
    });
    expect(await screen.findByText("La fiche n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(await heading()).toHaveTextContent(free.name);
  });
});

describe("fiche : droits", () => {
  it("un employé voit la fiche sans bouton d'action ni menu", async () => {
    open(free, [], { role: "EMPLOYE" });
    await heading();
    expect(screen.queryByRole("button", { name: /Autres actions pour/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Affecter" })).not.toBeInTheDocument();
  });

  it("un responsable voit « Affecter » et le menu d'actions", async () => {
    open(free, [], { role: "RESPONSABLE" });
    await heading();
    expect(screen.getByRole("button", { name: "Affecter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Autres actions pour ${free.name}` })).toBeInTheDocument();
  });
});

describe("fiche : changement de statut réel", () => {
  it("« Mettre en maintenance » envoie PATCH {status:IN_MAINTENANCE}, confirme sans « simulation » et relit la fiche", async () => {
    const patch = vi.fn(() => okJson({ ...free, status: "IN_MAINTENANCE" }));
    const { requests } = open(free, [], { handlers: [routes({ [`PATCH /equipments/${free.id}`]: patch })] });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Mettre en maintenance" }));
    expect(await screen.findByText("Statut modifié : En maintenance", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/equipments/${free.id}`)[0].body).toEqual({ status: "IN_MAINTENANCE" });
    await waitFor(() => expect(requestsTo(requests, "GET", `/equipments/${free.id}`).length).toBeGreaterThanOrEqual(2), SLOW);
  });

  it("l'API refuse (équipement devenu affecté) : message d'erreur, statut inchangé", async () => {
    open(free, [], { handlers: [routes({ [`PATCH /equipments/${free.id}`]: () => apiError(409, "EQUIPMENT_ASSIGNED", "Le statut d'un équipement affecté ne change que par un retour ou un transfert") })] });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Mettre en maintenance" }));
    expect(await screen.findByText("Statut inchangé", {}, SLOW)).toBeInTheDocument();
  });
});

describe("fiche : suppression et retrait réels", () => {
  const dialog = () => screen.findByRole("dialog", {}, SLOW);

  it("équipement sans historique : suppression définitive après confirmation, retour à la liste, sans « simulation »", async () => {
    const del = vi.fn(() => okJson({ deleted: true }));
    const { requests } = open(free, [], { handlers: [routes({ [`DELETE /equipments/${free.id}`]: del })] });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    expect(await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await screen.findByText("page liste", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "DELETE", `/equipments/${free.id}`)).toHaveLength(1);
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("double clic sur la confirmation : une seule suppression", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = open(free, [], {
      handlers: [routes({ [`DELETE /equipments/${free.id}`]: async () => (await gate, okJson({ deleted: true })) })],
    });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW);
    await userEvent.dblClick(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    release();
    await screen.findByText("page liste", {}, SLOW);
    expect(requestsTo(requests, "DELETE", `/equipments/${free.id}`)).toHaveLength(1);
  });

  it("équipement avec historique : la boîte propose le retrait du parc, qui envoie PATCH {status:RETIRED}", async () => {
    const history = assignedHistory.map((a) => ({ ...a, equipmentId: free.id, status: "RETURNED" as const }));
    const patch = vi.fn(() => okJson({ ...free, status: "RETIRED" }));
    const { requests } = open(free, history, { handlers: [routes({ [`PATCH /equipments/${free.id}`]: patch })] });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Retirer du parc…" }));
    const d = await dialog();
    await userEvent.click(await within(d).findByRole("button", { name: "Retirer du parc" }, SLOW));
    expect(await screen.findByText(`« ${free.name} » retiré du parc`, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/equipments/${free.id}`)[0].body).toEqual({ status: "RETIRED" });
    expect(requestsTo(requests, "DELETE", `/equipments/${free.id}`)).toHaveLength(0);
  });

  it("l'API signale un historique inconnu de l'écran (inventaire) : la boîte bascule sur le retrait du parc", async () => {
    open(free, [], {
      handlers: [routes({ [`DELETE /equipments/${free.id}`]: () => apiError(409, "EQUIPMENT_HAS_HISTORY", "Cet équipement figure dans des affectations ou des inventaires") })],
    });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW);
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await within(d).findByRole("button", { name: "Retirer du parc" }, SLOW)).toBeInTheDocument();
    expect(within(d).queryByRole("button", { name: "Supprimer l'équipement" })).not.toBeInTheDocument();
  });

  it("l'API signale une affectation active : la boîte devient « Suppression impossible » avec un accès au retour", async () => {
    open(free, [], {
      handlers: [routes({ [`DELETE /equipments/${free.id}`]: () => apiError(409, "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", "Cet équipement est actuellement affecté") })],
    });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW);
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await screen.findByRole("dialog", { name: "Suppression impossible" }, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retourner l'équipement" }));
    expect(await screen.findByText("page affectations", {}, SLOW)).toBeInTheDocument();
  });

  it("serveur injoignable : l'erreur s'explique dans la boîte, qui reste ouverte et réutilisable", async () => {
    let calls = 0;
    open(free, [], {
      handlers: [
        (request) => {
          if (request.method !== "DELETE") return undefined;
          calls += 1;
          if (calls === 1) throw new TypeError("Failed to fetch");
          return okJson({ deleted: true });
        },
      ],
    });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW);
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await within(d).findByText("Serveur injoignable", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await screen.findByText("page liste", {}, SLOW)).toBeInTheDocument();
  });

  it("403 (droits retirés entre-temps) : explication sur place, l'utilisateur garde son écran", async () => {
    open(free, [], { handlers: [routes({ [`DELETE /equipments/${free.id}`]: () => apiError(403, "FORBIDDEN", "Accès refusé") })] });
    await heading();
    await openActions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const d = await dialog();
    await within(d).findByText("La fiche est supprimée définitivement.", {}, SLOW);
    await userEvent.click(within(d).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await within(d).findByText("Action non autorisée", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText("Page introuvable")).not.toBeInTheDocument();
  });
});
