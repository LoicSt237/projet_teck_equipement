import { render, screen, within } from "@testing-library/react";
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
const signal = vi.fn();
vi.mock("../../lib/feedback", () => ({ signal: (kind: string) => signal(kind) }));

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

/** Téléphone : la requête « (max-width: 1023px) » est vraie. */
beforeEach(() => {
  signal.mockClear();
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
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

describe("scanner sur téléphone", () => {
  it("scan simple : la feuille de résultat montre l'équipement et ouvre sa fiche, le bip signale le succès", async () => {
    const e = mockDb.equipments[6]!;
    renderPage();
    await scan(e.id);
    const sheet = await screen.findByRole("status", { name: /Résultat du scan : Équipement identifié/ }, SLOW);
    expect(within(sheet).getByRole("heading", { name: e.name })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "Ouvrir la fiche complète" })).toHaveAttribute("href", `/equipements/${e.id}`);
    expect(signal).toHaveBeenCalledWith("success");
  });

  it("code inconnu : résultat annoncé tout de suite (alert), avec couleur, icône et titre en texte, bip d'erreur", async () => {
    renderPage();
    await scan("n'importe quoi");
    const sheet = await screen.findByRole("alert", { name: /Résultat du scan/ }, SLOW);
    expect(sheet).toHaveAccessibleName(/Équipement introuvable/);
    expect(within(sheet).getByText(/Code non reconnu/)).toBeInTheDocument();
    expect(signal).toHaveBeenCalledWith("error");
  });

  it("la feuille se ferme par la croix", async () => {
    renderPage();
    await scan("n'importe quoi");
    await userEvent.click(await screen.findByRole("button", { name: "Fermer le résultat" }, SLOW));
    expect(screen.queryByRole("alert", { name: /Résultat du scan/ })).not.toBeInTheDocument();
  });

  it("mode inventaire : compteur épinglé, liste de contrôle, pointage « Équipement vérifié », puis « Déjà vérifié » au second passage", async () => {
    const detail = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS")!;
    const todo = detail.items.find((i) => !i.found)!;
    renderPage();
    await screen.findByRole("option", { name: detail.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), detail.id);
    const hud = await screen.findByText(`${detail.totals.found} / ${detail.totals.total}`, {}, SLOW);
    expect(hud.closest('[role="status"]')).toHaveClass("rounded-lg");
    expect(screen.getByRole("list", { name: `Équipements de « ${detail.title} »` })).toBeInTheDocument();

    await scan(todo.equipmentId);
    expect(await screen.findByRole("status", { name: /Résultat du scan : Équipement vérifié/ }, SLOW)).toBeInTheDocument();
    await screen.findByText(`${detail.totals.found + 1} / ${detail.totals.total}`, {}, SLOW);

    await scan(todo.equipmentId);
    expect(await screen.findByRole("status", { name: /Résultat du scan : Déjà vérifié/ }, SLOW)).toBeInTheDocument();
  });

  it("équipement hors campagne : « Hors campagne » en alerte, sans lien vers la fiche", async () => {
    const detail = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS")!;
    const outside = mockDb.equipments.find((e) => !detail.items.some((i) => i.equipmentId === e.id))!;
    renderPage();
    await screen.findByRole("option", { name: detail.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), detail.id);
    await screen.findByText(`${detail.totals.found} / ${detail.totals.total}`, {}, SLOW);
    await scan(outside.id);
    const sheet = await screen.findByRole("alert", { name: /Résultat du scan/ }, SLOW);
    expect(sheet).toHaveAccessibleName(/Hors campagne/);
    expect(within(sheet).queryByRole("link", { name: "Ouvrir la fiche complète" })).not.toBeInTheDocument();
  });

  it("la saisie du numéro d'inventaire reste disponible (secours de la caméra)", () => {
    renderPage();
    expect(screen.getByLabelText("Numéro d'inventaire")).toBeInTheDocument();
  });
});
