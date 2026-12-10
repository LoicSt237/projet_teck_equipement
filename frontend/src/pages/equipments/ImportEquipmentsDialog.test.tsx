import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import EquipmentsPage from "./EquipmentsPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

describe("import d'équipements (données fictives)", () => {
  it("parcours complet simulé : aperçu d'exemple, import marqué « simulation », aucune requête réseau", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(
      <ThemeProvider>
        <ToastProvider>
          <MockDataProvider delayMs={0}>
            <MemoryRouter initialEntries={["/equipements"]}>
              <EquipmentsPage />
            </MemoryRouter>
          </MockDataProvider>
        </ToastProvider>
      </ThemeProvider>,
    );
    await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));
    const dialog = await screen.findByRole("dialog", { name: "Importer des équipements" }, SLOW);
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), new File(["a"], "parc.csv", { type: "text/csv" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Analyser le fichier" }));
    await within(dialog).findByText("Correspondance des colonnes", {}, SLOW);
    await userEvent.click(within(dialog).getByRole("button", { name: /^Importer/ }));
    expect(await within(dialog).findByText(/\(simulation\)/, {}, SLOW)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
