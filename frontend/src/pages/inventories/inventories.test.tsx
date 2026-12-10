import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import MaintenancePage from "../maintenance/MaintenancePage";
import InventoriesPage from "./InventoriesPage";
import InventoryDetailPage from "./InventoryDetailPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderAt(path: string) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/inventaires" element={<InventoriesPage />} />
              <Route path="/inventaires/:id" element={<InventoryDetailPage />} />
              <Route path="/maintenance" element={<MaintenancePage />} />
              <Route path="/equipements/:id" element={<Where />} />
            </Routes>
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const inProgress = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS" && i.items.length > 0)!;
const emptyCampaign = mockDb.inventoryDetails.find((i) => i.items.length === 0)!;
const completed = mockDb.inventoryDetails.find((i) => i.status === "COMPLETED")!;
const todoCount = inProgress.items.filter((i) => !i.found && !i.checkedAt).length;

describe("Inventaires — liste", () => {
  it("affiche les campagnes en cours avec leur avancement, puis les clôturées dans l'autre onglet", async () => {
    renderAt("/inventaires");
    await screen.findByRole("table", {}, SLOW);
    expect(screen.getAllByText(inProgress.title).length).toBeGreaterThan(0);
    expect(screen.queryByText(completed.title)).not.toBeInTheDocument();
    expect(screen.getAllByRole("progressbar", { name: `Avancement de « ${inProgress.title} »` }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("tab", { name: "Clôturées" }));
    await waitFor(() => expect(screen.getAllByText(completed.title).length).toBeGreaterThan(0), SLOW);
  });

  it("une campagne sans équipement le dit au lieu d'une barre vide", async () => {
    renderAt("/inventaires");
    await screen.findByRole("table", {}, SLOW);
    expect(screen.getAllByText("Aucun équipement ajouté").length).toBeGreaterThan(0);
  });

  it("la nouvelle campagne exige un titre, puis se confirme", async () => {
    renderAt("/inventaires");
    await screen.findByRole("table", {}, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle campagne d'inventaire" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la campagne" }));
    expect(await within(dialog).findByText(/Donnez un titre/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Titre/)).toHaveFocus();
    await userEvent.type(within(dialog).getByLabelText(/^Titre/), "Contrôle annuel", { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la campagne" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Campagne créée (simulation)")).toBeInTheDocument();
  });

  it("aperçu ?etat=erreur : message d'erreur", async () => {
    renderAt("/inventaires?etat=erreur");
    expect(await screen.findByText("Les campagnes n'ont pas pu être chargées", {}, SLOW)).toBeInTheDocument();
  });
});

describe("Inventaires — détail", () => {
  it("compte les équipements trouvés, introuvables et à contrôler", async () => {
    renderAt(`/inventaires/${inProgress.id}`);
    await screen.findByRole("heading", { level: 1, name: inProgress.title }, SLOW);
    expect(screen.getByRole("tab", { name: `À contrôler (${todoCount})` })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: `Tous (${inProgress.items.length})` })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Équipements retrouvés" })).toHaveAttribute("aria-valuenow", String(inProgress.totals.found));
  });

  it("marquer « trouvé » met à jour les compteurs et l'annonce lecteur d'écran", async () => {
    renderAt(`/inventaires/${inProgress.id}`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    await userEvent.click(screen.getByRole("tab", { name: /^À contrôler/ }));
    const target = inProgress.items.find((i) => !i.found && !i.checkedAt)!;
    const [button] = await screen.findAllByRole("button", { name: `Marquer ${target.equipmentName} comme trouvé` }, SLOW);
    await userEvent.click(button);
    expect(screen.getByRole("tab", { name: `À contrôler (${todoCount - 1})` })).toBeInTheDocument();
    expect(screen.getAllByRole("status").some((r) => r.textContent === `${target.equipmentName} : trouvé.`)).toBe(true);
  });

  it("« introuvable » demande une note facultative limitée à 500 caractères", async () => {
    renderAt(`/inventaires/${inProgress.id}`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    await userEvent.click(screen.getByRole("tab", { name: /^À contrôler/ }));
    const target = inProgress.items.find((i) => !i.found && !i.checkedAt)!;
    const [button] = await screen.findAllByRole("button", { name: `Marquer ${target.equipmentName} comme introuvable` }, SLOW);
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Équipement introuvable" });
    await userEvent.type(within(dialog).getByLabelText("Note"), "x".repeat(510), { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Marquer introuvable" }));
    expect(await within(dialog).findByText(/10 en trop/)).toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText("Note"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Marquer introuvable" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(screen.getByRole("tab", { name: `À contrôler (${todoCount - 1})` })).toBeInTheDocument();
  });

  it("la clôture prévient du nombre d'équipements non contrôlés, puis verrouille le pointage", async () => {
    renderAt(`/inventaires/${inProgress.id}`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Clôturer la campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Clôturer la campagne ?" });
    expect(dialog).toHaveTextContent(`${todoCount} équipements n'ont pas encore été contrôlés`);
    await userEvent.click(within(dialog).getByRole("button", { name: "Clôturer" }));
    expect(await screen.findByText("Campagne clôturée")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clôturer la campagne" })).not.toBeInTheDocument();
    for (const b of screen.getAllByRole("button", { name: /^Marquer .* comme trouvé$/ })) expect(b).toBeDisabled();
  });

  it("une campagne déjà clôturée est en lecture seule", async () => {
    renderAt(`/inventaires/${completed.id}`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    expect(screen.getByText("Campagne clôturée")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clôturer la campagne" })).not.toBeInTheDocument();
  });

  it("une campagne vide propose un état vide explicite", async () => {
    renderAt(`/inventaires/${emptyCampaign.id}`);
    expect(await screen.findByText("Aucun équipement dans cette campagne", {}, SLOW)).toBeInTheDocument();
  });

  it("campagne inconnue : message clair", async () => {
    renderAt("/inventaires/inconnue");
    expect(await screen.findByText("Campagne introuvable", {}, SLOW)).toBeInTheDocument();
  });
});

describe("Maintenance", () => {
  const maintenance = mockDb.equipments.filter((e) => e.status === "IN_MAINTENANCE");

  it("liste uniquement les équipements en maintenance avec leur nombre", async () => {
    renderAt("/maintenance");
    await screen.findByRole("table", {}, SLOW);
    const figures = screen.getByRole("region", { name: "Indicateurs" });
    expect(within(figures).getByText("En maintenance").nextElementSibling).toHaveTextContent(String(maintenance.length));
    expect(screen.getAllByText(maintenance[0].serialNumber).length).toBeGreaterThan(0);
    const other = mockDb.equipments.find((e) => e.status === "AVAILABLE")!;
    expect(screen.queryByText(other.serialNumber)).not.toBeInTheDocument();
  });

  it("remettre en service demande confirmation (focus sur Annuler) puis confirme", async () => {
    renderAt("/maintenance");
    await screen.findByRole("table", {}, SLOW);
    const [button] = screen.getAllByRole("button", { name: `Remettre en service : ${maintenance[0].name}` });
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Remettre en service ?" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole("button", { name: "Remettre en service" }));
    expect(await screen.findByText(/remis en service \(simulation\)/)).toBeInTheDocument();
  });

  it("aperçu ?etat=vide : état vide explicite", async () => {
    renderAt("/maintenance?etat=vide");
    expect(await screen.findByText("Aucun équipement en maintenance", {}, SLOW)).toBeInTheDocument();
  });
});
