import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import CategoriesPage from "./CategoriesPage";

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
          <MemoryRouter initialEntries={["/categories"]}>
            <CategoriesPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("Catégories (données fictives)", () => {
  it("liste les catégories fictives avec leur nombre d'équipements calculé", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Liste des catégories" }, SLOW);
    const first = mockDb.categories[0];
    const row = within(table).getByText(first.name).closest("tr")!;
    const count = mockDb.equipments.filter((e) => e.categoryId === first.id).length;
    expect(within(row).getByText(String(count))).toBeInTheDocument();
  });

  it("l'import est simulé : aucune requête réseau, résultat marqué « simulation »", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderPage();
    await screen.findByRole("table", {}, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));
    const dialog = await screen.findByRole("dialog", { name: "Importer des catégories" }, SLOW);
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), new File(["Nom\nA"], "c.csv", { type: "text/csv" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Importer" }));
    expect(await within(dialog).findByText(/\(simulation\)/, {}, SLOW)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("vider la liste est simulé : mot de passe exigé, résultat marqué « simulation »", async () => {
    renderPage();
    await screen.findByRole("table", {}, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
    const dialog = await screen.findByRole("dialog", { name: "Vider la liste des catégories" }, SLOW);
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await within(dialog).findByText("Saisissez votre mot de passe pour confirmer.", {}, SLOW)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "peu importe");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await screen.findByText("Liste vidée (simulation)", {}, SLOW)).toBeInTheDocument();
  });

  it("suppression d'une catégorie qui contient des équipements : refus expliqué avant l'appel", async () => {
    renderPage();
    await screen.findByRole("table", {}, SLOW);
    const used = mockDb.categories.find((c) => mockDb.equipments.some((e) => e.categoryId === c.id))!;
    await userEvent.click(await screen.findByRole("button", { name: `Actions pour ${used.name}` }, SLOW));
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    expect(await screen.findByRole("dialog", { name: "Suppression impossible" }, SLOW)).toBeInTheDocument();
  });
});
