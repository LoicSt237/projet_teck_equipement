import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { NOW } from "../../data/mock/helpers";
import { MockDataProvider } from "../../data/providers";
import { computeReports } from "../../data/reports";
import type { MockDb } from "../../data/types";
import { ThemeProvider } from "../../theme/ThemeProvider";
import ReportsPage from "./ReportsPage";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderAt(path = "/rapports", db?: MockDb) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0} db={db}>
          <MemoryRouter initialEntries={[path]}>
            <ReportsPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const reports = computeReports(mockDb, NOW);
const ready = async (path?: string, db?: MockDb) => {
  renderAt(path, db);
  await screen.findByRole("tablist", { name: "Rapports" });
};

describe("Rapports — état nominal", () => {
  it("annonce la page et propose les trois rapports avec leur nombre de résultats", async () => {
    await ready();
    expect(screen.getByRole("heading", { level: 1, name: "Rapports" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: `Garanties à échéance (${reports.warranty.length})` })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: `Retours en retard (${reports.overdue.length})` })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: `À compléter (${reports.toComplete.length})` })).toBeInTheDocument();
  });

  it("valeur d'acquisition par catégorie : total en FCFA, détail par catégorie, équipements sans prix signalés", async () => {
    await ready();
    const card = screen.getByRole("heading", { name: "Valeur d'acquisition par catégorie" }).closest("div.rounded-lg") as HTMLElement;
    expect(card).toHaveTextContent(/Total : [\d\s]+FCFA/);
    const meters = within(card).getAllByRole("meter");
    expect(meters).toHaveLength(reports.valueByCategory.length);
    // Les montants utilisent une espace insécable avant l'unité : jamais « 850 000 » puis « FCFA » à la ligne suivante.
    expect(card.textContent).toContain(String.fromCharCode(0x00a0) + "FCFA");
    // Signalé par catégorie (« dont N sans prix renseigné ») ET en bas de carte (« ne sont pas comptés dans ces totaux »).
    expect(within(card).getAllByText(/sans prix renseigné/).length).toBeGreaterThan(0);
    expect(within(card).getByText(/ne sont pas comptés dans ces totaux|n'est pas compté|ils ne sont pas comptés/)).toBeInTheDocument();
  });

  it("accorde « équipement » au singulier pour une catégorie qui n'en compte qu'un (« 1 équipement », pas « 1 équipements »)", async () => {
    await ready();
    const card = screen.getByRole("heading", { name: "Valeur d'acquisition par catégorie" }).closest("div.rounded-lg") as HTMLElement;
    expect(reports.valueByCategory.some((c) => c.count === 1)).toBe(true);
    expect(card.textContent).not.toMatch(/\b1 équipements\b/);
    expect(within(card).getByText("1 équipement")).toBeInTheDocument();
  });

  it("garanties : tableau avec numéros de série en police mono, état « Expirée » ou « Bientôt » en texte, première page de 8", async () => {
    await ready();
    const panel = screen.getByRole("tabpanel");
    const table = within(panel).getByRole("table", { name: "Garanties à échéance" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(Math.min(8, reports.warranty.length));
    expect(within(table).getAllByText(/^(Expirée|Bientôt)$/).length).toBe(rows.length);
    expect(within(table).getByText(reports.warranty[0].serialNumber).closest("td")).toHaveClass("font-mono");
    // Le plus urgent (garantie expirée depuis le plus longtemps) est en tête.
    expect(rows[0]).toHaveTextContent(reports.warranty[0].serialNumber);
  });

  it("pagination : le nombre de résultats est annoncé et on passe à la page suivante", async () => {
    await ready();
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText(`${reports.warranty.length} résultats`.replace(/\B(?=(\d{3})+(?!\d))/g, " "), { exact: false })).toBeInTheDocument();
    if (reports.warranty.length > 8) {
      await userEvent.click(within(panel).getByRole("button", { name: /Suivant/ }));
      expect(within(panel).getByText(/Page 2 sur/)).toBeInTheDocument();
    }
  });

  it("retours en retard : bénéficiaire et retour prévu en date relative", async () => {
    await ready();
    await userEvent.click(screen.getByRole("tab", { name: /Retours en retard/ }));
    const panel = screen.getByRole("tabpanel");
    const table = within(panel).getByRole("table", { name: "Retours en retard" });
    const first = reports.overdue[0];
    expect(within(table).getByText(first.serialNumber!)).toBeInTheDocument();
    expect(within(table).getAllByText(/il y a|hier|avant-hier/).length).toBeGreaterThan(0);
    expect(within(table).getAllByText((_, el) => el?.tagName === "TIME").length).toBeGreaterThan(0);
  });

  it("à compléter : numéros provisoires TMP- et statut en français", async () => {
    await ready();
    await userEvent.click(screen.getByRole("tab", { name: /À compléter/ }));
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getAllByText(/^TMP-/).length).toBeGreaterThan(0);
    expect(within(panel).getAllByText("À compléter").length).toBeGreaterThan(0);
  });

  it("export : un format au choix (CSV, Excel) et une confirmation qui nomme le rapport", async () => {
    await ready();
    const panel = screen.getByRole("tabpanel");
    const format = within(panel).getByLabelText("Format");
    expect(within(format).getAllByRole("option").map((o) => o.textContent)).toEqual(["CSV", "Excel (XLSX)"]);
    await userEvent.selectOptions(format, "xlsx");
    await userEvent.click(within(panel).getByRole("button", { name: "Exporter" }));
    expect(await screen.findByText("Export XLSX lancé : Garanties à échéance (simulation)")).toBeInTheDocument();
  });

  it("changer de rapport revient en première page et affiche le bon tableau", async () => {
    await ready();
    await userEvent.click(screen.getByRole("tab", { name: /Retours en retard/ }));
    expect(screen.getByRole("table", { name: "Retours en retard" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Garanties à échéance" })).not.toBeInTheDocument();
  });
});

describe("Rapports — vide, chargement, erreur", () => {
  it("un rapport sans résultat explique pourquoi et n'offre pas d'export", async () => {
    const calm: MockDb = { ...mockDb, equipments: mockDb.equipments.filter((e) => e.status !== "A_COMPLETER") };
    await ready("/rapports", calm);
    await userEvent.click(screen.getByRole("tab", { name: /À compléter \(0\)/ }));
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("heading", { name: "Aucun équipement à compléter" })).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Exporter" })).not.toBeInTheDocument();
  });

  it("base vide (?etat=vide) : un seul message clair, ni onglets ni valeur", async () => {
    renderAt("/rapports?etat=vide");
    expect(await screen.findByRole("heading", { name: "Aucun équipement dans le parc" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByText(/Valeur d'acquisition/)).not.toBeInTheDocument();
  });

  it("chargement (?etat=chargement) : squelette annoncé, titre déjà visible", async () => {
    renderAt("/rapports?etat=chargement");
    expect(screen.getByRole("heading", { level: 1, name: "Rapports" })).toBeInTheDocument();
    const label = await screen.findByText("Chargement des rapports");
    expect(label.closest("[role=status]")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  it("erreur (?etat=erreur) : message et « Réessayer » qui relance", async () => {
    renderAt("/rapports?etat=erreur");
    expect(await screen.findByText("Les rapports n'ont pas pu être chargés")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(screen.getByText("Les rapports n'ont pas pu être chargés")).toBeInTheDocument());
  });
});
