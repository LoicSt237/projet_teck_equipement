import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEntry, DashboardKpis } from "../../data/types";
import auditFixture from "../../test/fixtures/api/audit-logs.json";
import kpisFixture from "../../test/fixtures/api/dashboard-kpis.json";
import { apiError, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import DashboardPage from "./DashboardPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration), typées.
const kpis = kpisFixture.data as DashboardKpis;
const audit = auditFixture.data as AuditEntry[];

function open(options: { handlers?: Handler[]; role?: "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE" } = {}) {
  return renderApi(<DashboardPage />, {
    path: "/",
    routePath: "/",
    role: options.role,
    handlers: [
      ...(options.handlers ?? []),
      routes({
        "GET /dashboard/kpis": () => okJson(kpis),
        "GET /audit-logs": () => okJson(audit, pageMeta(1, 8, 79)),
      }),
    ],
  });
}
const ready = () => screen.findByRole("group", { name: "Chiffres clés" }, SLOW);

describe("tableau de bord contre l'API", () => {
  it("vue d'ensemble : chaque chiffre affiché est celui de la réponse réelle ; aucun montant de maintenance", async () => {
    open();
    await ready();
    const { situation, parkValue, topDepartments } = kpis.overview;
    expect(Object.values(situation).reduce((a, b) => a + b, 0)).toBe(kpis.equipments.total);
    const list = within(screen.getByRole("heading", { name: "Équipements" }).closest("div.rounded-lg") as HTMLElement).getByRole("list", { name: "Répartition par situation" });
    for (const [label, key] of [["En service", "inService"], ["En stock", "inStock"], ["En maintenance", "inMaintenance"], ["En panne", "broken"]] as const) {
      expect(within(within(list).getByText(label).closest("li")!).getByText(String(situation[key]))).toBeInTheDocument();
    }
    const value = screen.getByRole("heading", { name: "Valeur du parc" }).closest("div.rounded-lg") as HTMLElement;
    const plain = (text: string) => text.split(String.fromCharCode(0x00a0)).join(" ").split(String.fromCharCode(0x202f)).join(" ");
    expect(within(value).getByText((_, el) => el?.tagName === "P" && plain(el.textContent ?? "").endsWith("FCFA") && plain(el.textContent ?? "").replace(/\D/g, "") === String(Math.trunc(parkValue.total)))).toBeInTheDocument();
    const top = screen.getByRole("heading", { name: "Services qui utilisent le plus d'équipements" }).closest("div.rounded-lg") as HTMLElement;
    for (const d of topDepartments) expect(within(top).getByRole("meter", { name: d.name })).toHaveAttribute("aria-valuenow", String(d.count));
    expect(document.body).not.toHaveTextContent(/Maintenance ce mois/i);
  });

  it("carte « Équipements à surveiller » : compteur réel et lien vers la liste ; absente quand l'API n'envoie pas le compteur (employé)", async () => {
    const view = open();
    await ready();
    const card = screen.getByRole("link", { name: /Équipements à surveiller/ });
    expect(card).toHaveAttribute("href", "/inventaires/fantomes");
    expect(within(card).getByText(String(kpis.inventories.ghostEquipments))).toBeInTheDocument();
    view.unmount();

    const { inventories, ...rest } = kpis;
    open({ role: "EMPLOYE", handlers: [routes({ "GET /dashboard/kpis": () => okJson({ ...rest, inventories: { inProgress: inventories.inProgress } }) })] });
    await ready();
    expect(screen.queryByRole("link", { name: /Équipements à surveiller/ })).not.toBeInTheDocument();
  });

  it("affiche les indicateurs réels : équipements, affectations en cours, inventaires en cours", async () => {
    open();
    const figures = await ready();
    expect(within(figures).getByText(String(kpis.equipments.total))).toBeInTheDocument();
    expect(within(figures).getByText(String(kpis.assignments.active))).toBeInTheDocument();
    expect(within(figures).getByText(String(kpis.inventories.inProgress))).toBeInTheDocument();
  });

  it("la répartition par statut et par catégorie vient de la réponse de l'API, libellés du serveur compris", async () => {
    open();
    await ready();
    for (const category of kpis.equipments.byCategory) expect(screen.getAllByText(category.name).length).toBeGreaterThan(0);
    for (const status of Object.keys(kpis.equipments.byStatus) as Array<keyof typeof kpis.equipments.byStatus>) {
      expect(screen.getAllByText(kpis.labels.status[status]).length).toBeGreaterThan(0);
    }
  });

  it("aucune donnée fictive n'est affichée", async () => {
    open();
    await ready();
    expect(document.body).not.toHaveTextContent("Jean-Marc Nkoulou");
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("l'activité récente lit les 8 dernières entrées du journal (administrateur)", async () => {
    const { requests } = open();
    const card = await screen.findByRole("heading", { name: "Activité récente" }, SLOW);
    expect(card).toBeInTheDocument();
    await waitFor(() => expect(requestsTo(requests, "GET", "/audit-logs")).toHaveLength(1), SLOW);
    expect(requestsTo(requests, "GET", "/audit-logs")[0].query.get("limit")).toBe("8");
    expect(await screen.findByRole("link", { name: "Voir tout le journal" }, SLOW)).toHaveAttribute("href", "/audit");
  });

  it("un employé voit les indicateurs SANS carte d'activité, et le journal n'est même pas demandé (pas de 403 qui masquerait la page)", async () => {
    const { requests } = open({ role: "EMPLOYE" });
    await ready();
    expect(screen.queryByRole("heading", { name: "Activité récente" })).not.toBeInTheDocument();
    expect(requestsTo(requests, "GET", "/audit-logs")).toHaveLength(0);
    expect(screen.queryByText("Page introuvable")).not.toBeInTheDocument();
  });

  it("un échec du journal reste confiné à la carte d'activité : les indicateurs restent affichés", async () => {
    open({ handlers: [routes({ "GET /audit-logs": () => apiError(500, "INTERNAL_ERROR", "x") })] });
    await ready();
    expect(await screen.findByText("Activité indisponible", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Chiffres clés" })).toBeInTheDocument();
  });

  it("erreur 500 sur les indicateurs : état d'erreur avec « Réessayer »", async () => {
    let fail = true;
    open({ handlers: [routes({ "GET /dashboard/kpis": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(kpis)) })] });
    expect(await screen.findByText("Le tableau de bord n'a pas pu être chargé", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    await ready();
  });

  it("parc vide : invitation à ajouter le premier équipement", async () => {
    const empty: DashboardKpis = { ...kpis, equipments: { total: 0, byStatus: {}, byCategory: [] }, assignments: { active: 0, byAssigneeType: { USER: 0, DEPARTMENT: 0, POSITION: 0 } } };
    open({ handlers: [routes({ "GET /dashboard/kpis": () => okJson(empty) })] });
    expect(await screen.findByRole("heading", { name: "Aucun équipement dans le parc" }, SLOW)).toBeInTheDocument();
  });
});

describe("tableau de bord : actions selon le rôle", () => {
  it("un responsable voit « Exporter le parc » et « Ajouter un équipement » (vers le formulaire de création)", async () => {
    open({ role: "RESPONSABLE" });
    await ready();
    expect(screen.getByRole("button", { name: "Exporter le parc" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter un équipement" })).toHaveAttribute("href", "/equipements/nouveau");
  });

  it("un employé ne voit ni l'export ni l'ajout", async () => {
    open({ role: "EMPLOYE" });
    await ready();
    expect(screen.queryByRole("button", { name: "Exporter le parc" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ajouter un équipement" })).not.toBeInTheDocument();
  });

  it("un auditeur voit l'activité mais ni l'export ni l'ajout", async () => {
    open({ role: "AUDITEUR" });
    await ready();
    expect(await screen.findByRole("heading", { name: "Activité récente" }, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exporter le parc" })).not.toBeInTheDocument();
  });

  it("« Exporter le parc » télécharge le fichier du serveur, sans « simulation »", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:test" });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
    const { requests } = open({
      handlers: [routes({ "GET /equipments/export": () => new Response("a;b\n", { status: 200, headers: { "X-Total-Count": String(kpis.equipments.total), "Content-Disposition": 'attachment; filename="parc.csv"' } }) })],
    });
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Exporter le parc" }));
    expect(await screen.findByText(`Export téléchargé : ${kpis.equipments.total} équipements`, {}, SLOW)).toBeInTheDocument();
    expect(Object.fromEntries(requestsTo(requests, "GET", "/equipments/export")[0].query)).toEqual({ format: "csv" });
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});
