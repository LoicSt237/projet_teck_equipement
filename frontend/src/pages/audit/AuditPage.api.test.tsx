import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEntry } from "../../data/types";
import auditFixture from "../../test/fixtures/api/audit-logs.json";
import { apiError, lastQuery, okJson, pageMeta, renderApi, routes } from "../../test/apiHarness";
import AuditPage from "./AuditPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponse RÉELLE de l'API (jeu de démonstration), typée.
const entries = auditFixture.data as unknown as AuditEntry[];
const total = auditFixture.meta.total;

function open(list: AuditEntry[] = entries) {
  return renderApi(<AuditPage />, {
    path: "/audit",
    routePath: "/audit",
    handlers: [routes({ "GET /audit-logs": () => okJson(list, pageMeta(1, 25, list.length === entries.length ? total : list.length)) })],
  });
}

describe("journal d'audit contre l'API", () => {
  it("affiche les entrées réelles et leur nombre total", async () => {
    open();
    await screen.findByRole("table", {}, SLOW);
    expect(screen.getAllByText(new RegExp(`${total} entrées`)).length).toBeGreaterThan(0);
  });

  it("première requête : 25 par page, aucun paramètre vide", async () => {
    const { requests } = open();
    await screen.findByRole("table", {}, SLOW);
    expect(Object.fromEntries(lastQuery(requests, "/audit-logs")!)).toEqual({ page: "1", limit: "25" });
  });

  it("recherche, module (category) et jour sont transmis à l'API", async () => {
    const { requests } = open();
    await screen.findByRole("table", {}, SLOW);
    await userEvent.type(screen.getByLabelText("Rechercher"), "login");
    await waitFor(() => expect(lastQuery(requests, "/audit-logs")?.get("search")).toBe("login"), SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Module"), "auth");
    await waitFor(() => expect(lastQuery(requests, "/audit-logs")?.get("category")).toBe("auth"), SLOW);
    await userEvent.type(screen.getByLabelText("Jour"), "2026-11-09");
    await waitFor(() => expect(lastQuery(requests, "/audit-logs")?.get("date")).toBe("2026-11-09"), SLOW);
    expect(lastQuery(requests, "/audit-logs")?.get("page")).toBe("1");
  });

  it("le détail d'une entrée s'ouvre avec ses informations", async () => {
    open();
    await screen.findByRole("table", {}, SLOW);
    await userEvent.click(screen.getAllByRole("button", { name: /^Voir le détail/ })[0]);
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    expect(within(dialog).getByText(entries[0].action)).toBeInTheDocument();
  });

  it("aucun résultat : état vide filtré", async () => {
    open([]);
    expect(await screen.findByText("Le journal est vide", {}, SLOW)).toBeInTheDocument();
  });

  it("erreur 500 : état d'erreur", async () => {
    renderApi(<AuditPage />, { path: "/audit", routePath: "/audit", handlers: [routes({ "GET /audit-logs": () => apiError(500, "INTERNAL_ERROR", "x") })] });
    expect(await screen.findByText("Le journal n'a pas pu être chargé", {}, SLOW)).toBeInTheDocument();
  });
});
