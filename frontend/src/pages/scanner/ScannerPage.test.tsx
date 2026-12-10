import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import ScannerPage from "./ScannerPage";

vi.mock("../../components/scanner/QrScanner", () => ({
  QrScanner: ({ onScan }: { onScan: (text: string) => void }) => (
    <button type="button" onClick={() => onScan(window.__scan ?? "")}>
      Présenter le code
    </button>
  ),
}));
declare global {
  interface Window {
    __scan?: string;
  }
}
vi.mock("../../lib/feedback", () => ({ signal: vi.fn() }));

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderPage() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={["/scanner"]}>
            <ScannerPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}
const scan = async (text: string) => {
  window.__scan = text;
  await userEvent.click(screen.getByRole("button", { name: "Présenter le code" }));
};
const recent = () => screen.getByRole("list", { name: "Derniers scans" });

describe("scanner (données fictives)", () => {
  it("scan simple par numéro saisi : résumé de l'équipement et lien vers sa fiche", async () => {
    const e = mockDb.equipments[4]!;
    renderPage();
    await userEvent.type(screen.getByLabelText("Numéro d'inventaire"), `${e.inventoryNumber}{Enter}`);
    expect(await screen.findByRole("heading", { name: e.name }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir la fiche complète" })).toHaveAttribute("href", `/equipements/${e.id}`);
  });

  it("scan simple par QR (adresse de la fiche)", async () => {
    const e = mockDb.equipments[6]!;
    renderPage();
    await scan(`https://parc.exemple.cm/e/${e.id}`);
    expect(await screen.findByRole("heading", { name: e.name }, SLOW)).toBeInTheDocument();
  });

  it("mode inventaire simulé : pointage marqué « simulation », compteur avancé, second scan = déjà vérifié, aucun appel réseau", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const detail = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS")!;
    const todo = detail.items.find((i) => !i.found)!;
    renderPage();
    await screen.findByRole("option", { name: detail.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), detail.id);
    const before = detail.totals.found;
    await screen.findByText(`${before} / ${detail.totals.total} équipements vérifiés`, {}, SLOW);

    await scan(todo.equipmentId);
    expect(await within(recent()).findByText(/vérifié.*\(simulation\)|\(simulation\)/, {}, SLOW)).toBeInTheDocument();
    await screen.findByText(`${before + 1} / ${detail.totals.total} équipements vérifiés`, {}, SLOW);

    await scan(todo.equipmentId);
    expect(await within(recent()).findByText(/déjà vérifié/, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText(`${before + 1} / ${detail.totals.total} équipements vérifiés`)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("équipement hors campagne refusé en mode inventaire simulé", async () => {
    const detail = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS")!;
    const outside = mockDb.equipments.find((e) => !detail.items.some((i) => i.equipmentId === e.id))!;
    renderPage();
    await screen.findByRole("option", { name: detail.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), detail.id);
    await screen.findByRole("progressbar", {}, SLOW);
    await scan(outside.id);
    await waitFor(() => expect(within(recent()).getByText(/ne fait pas partie de cette campagne : refusé/)).toBeInTheDocument(), SLOW);
  });

  it("changer de campagne remet le compteur simulé à zéro", async () => {
    const campaigns = mockDb.inventoryDetails.filter((i) => i.status === "IN_PROGRESS");
    if (campaigns.length < 2) return;
    renderPage();
    await screen.findByRole("option", { name: campaigns[0]!.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), campaigns[0]!.id);
    const todo = campaigns[0]!.items.find((i) => !i.found)!;
    await screen.findByRole("progressbar", {}, SLOW);
    await scan(todo.equipmentId);
    await screen.findByText(`${campaigns[0]!.totals.found + 1} / ${campaigns[0]!.totals.total} équipements vérifiés`, {}, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), campaigns[1]!.id);
    await screen.findByText(`${campaigns[1]!.totals.found} / ${campaigns[1]!.totals.total} équipements vérifiés`, {}, SLOW);
  });
});
