import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import LabelsPage, { LABELS_PER_PAGE, MAX_LABELS, paginate } from "./LabelsPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderPage(ids: string[] = []) {
  const search = ids.length ? `?ids=${ids.join(",")}` : "";
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[`/etiquettes${search}`]}>
            <Routes>
              <Route path="/etiquettes" element={<LabelsPage />} />
              <Route path="/equipements" element={<p>liste</p>} />
            </Routes>
            <Where />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}
const ids = (n: number) => mockDb.equipments.slice(0, n).map((e) => e.id);

describe("répartition en pages A4", () => {
  it.each([
    [1, [1]],
    [12, [12]],
    [21, [21]],
    [22, [21, 1]],
    [50, [21, 21, 8]],
    [100, [21, 21, 21, 21, 16]],
  ])("%i étiquettes → pages de %j, aucune étiquette coupée ni perdue", (count, sizes) => {
    const items = Array.from({ length: count }, (_, i) => i);
    const pages = paginate(items);
    expect(pages.map((p) => p.length)).toEqual(sizes);
    expect(pages.flat()).toEqual(items);
    expect(pages.every((p) => p.length <= LABELS_PER_PAGE)).toBe(true);
  });

  it("aucune étiquette : aucune page", () => {
    expect(paginate([])).toEqual([]);
  });
});

describe("page des étiquettes (données fictives)", () => {
  it("sans sélection : invitation à choisir, impression indisponible", async () => {
    renderPage();
    expect(await screen.findByText("Aucune étiquette choisie", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Imprimer" })).toBeDisabled();
  });

  it("une étiquette par équipement : QR, numéro d'inventaire et nom", async () => {
    const chosen = ids(3);
    renderPage(chosen);
    const sheet = await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    await waitFor(() => expect(within(sheet).getAllByRole("img")).toHaveLength(3), SLOW);
    for (const id of chosen) {
      const e = mockDb.equipments.find((x) => x.id === id)!;
      expect(within(sheet).getByRole("img", { name: `QR code de ${e.inventoryNumber}` })).toBeInTheDocument();
      expect(within(sheet).getByText(e.inventoryNumber)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Imprimer (3 étiquettes)" })).toBeEnabled();
  });

  it("23 étiquettes : deux pages, la seconde avec 2 étiquettes", async () => {
    renderPage(ids(23));
    const sheet = await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    const pages = sheet.querySelectorAll(".label-page");
    expect(pages).toHaveLength(2);
    expect(pages[0]!.querySelectorAll(".label")).toHaveLength(21);
    expect(pages[1]!.querySelectorAll(".label")).toHaveLength(2);
  });

  it("plafond : au plus 100 étiquettes lues dans l'adresse", async () => {
    renderPage(ids(MAX_LABELS + 5));
    const sheet = await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    expect(sheet.querySelectorAll(".label").length).toBeLessThanOrEqual(MAX_LABELS);
  });

  it("retirer une étiquette met à jour la planche et l'adresse", async () => {
    const chosen = ids(2);
    renderPage(chosen);
    await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    const first = mockDb.equipments.find((e) => e.id === chosen[0])!;
    await userEvent.click(screen.getByRole("button", { name: `Retirer ${first.name}` }));
    await waitFor(() => expect(document.querySelectorAll(".label")).toHaveLength(1), SLOW);
    expect(screen.getByTestId("where")).toHaveTextContent(`ids=${chosen[1]}`);
  });

  it("ajouter par la recherche : trouve par numéro d'inventaire et ajoute à la planche", async () => {
    renderPage();
    const target = mockDb.equipments[4]!;
    await userEvent.type(await screen.findByLabelText("Rechercher un équipement", {}, SLOW), target.inventoryNumber);
    await userEvent.click(await screen.findByRole("button", { name: `Ajouter ${target.name}` }, SLOW));
    await waitFor(() => expect(document.querySelectorAll(".label")).toHaveLength(1), SLOW);
    expect(screen.getByTestId("where")).toHaveTextContent(`ids=${target.id}`);
    expect(screen.getByRole("button", { name: `Ajouté ${target.name}` })).toBeDisabled();
  });

  it("identifiants inconnus : seules les étiquettes valides sont affichées", async () => {
    renderPage([mockDb.equipments[0]!.id, "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10"]);
    await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    expect(document.querySelectorAll(".label")).toHaveLength(1);
  });

  it("imprimer appelle l'impression du navigateur", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    renderPage(ids(1));
    await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    await userEvent.click(screen.getByRole("button", { name: /^Imprimer/ }));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });
});
