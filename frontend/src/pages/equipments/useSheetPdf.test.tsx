import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import type { Equipment } from "../../data/types";
import { apiError, okJson, renderApi, requestsTo, routes } from "../../test/apiHarness";
import { ThemeProvider } from "../../theme/ThemeProvider";
import EquipmentDetailPage from "./EquipmentDetailPage";
import { MAX_SHEETS, useSheetPdf } from "./useSheetPdf";

const build = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
vi.mock("../../lib/pdf/sheetPdf", async (original) => ({ ...(await original<typeof import("../../lib/pdf/sheetPdf")>()), buildSheetsPdf: build }));
vi.mock("../../lib/download", () => ({ saveBlob: save }));

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  build.mockReset();
  save.mockReset();
  build.mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Harness({ equipments }: { equipments: Equipment[] }) {
  const pdf = useSheetPdf();
  return (
    <div>
      <button type="button" onClick={() => void pdf.run(equipments)}>
        Produire
      </button>
      <button type="button" onClick={pdf.cancel}>
        Annuler
      </button>
      <p>{pdf.progress ? `${pdf.progress.done}/${pdf.progress.total}` : "inactif"}</p>
    </div>
  );
}

function renderMock(equipments: Equipment[]) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter>
            <Harness equipments={equipments} />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("génération de PDF de fiches", () => {
  it("un seul fichier pour plusieurs équipements, avec l'historique de chacun (données fictives)", async () => {
    const chosen = mockDb.equipments.slice(0, 12);
    renderMock(chosen);
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), SLOW);
    expect(build).toHaveBeenCalledTimes(1);
    const items = build.mock.calls[0]![0] as Array<{ equipment: Equipment; history: Array<{ equipmentId: string }> }>;
    expect(items.map((i) => i.equipment.id)).toEqual(chosen.map((e) => e.id));
    for (const item of items) expect(item.history.every((a) => a.equipmentId === item.equipment.id)).toBe(true);
    expect(save.mock.calls[0]![1]).toMatch(/^fiches-equipements-12-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(await screen.findByText("12 fiches enregistrées dans un seul PDF")).toBeInTheDocument();
  });

  it("une fiche : fichier nommé d'après le numéro d'inventaire", async () => {
    const one = mockDb.equipments[2]!;
    renderMock([one]);
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), SLOW);
    expect(save.mock.calls[0]![1]).toBe(`fiche-${one.inventoryNumber}.pdf`);
    expect(await screen.findByText("Fiche PDF enregistrée")).toBeInTheDocument();
  });

  it(`plus de ${MAX_SHEETS} équipements : refusé avant toute génération, avec la limite`, async () => {
    const tooMany = Array.from({ length: MAX_SHEETS + 1 }, (_, i) => ({ ...mockDb.equipments[0]!, id: `e${i}` }));
    renderMock(tooMany);
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    expect(await screen.findByText(`Trop de fiches : ${MAX_SHEETS} au plus par fichier`)).toBeInTheDocument();
    expect(build).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("annulation : message, aucun fichier, l'écran redevient disponible", async () => {
    build.mockImplementation(
      (_items: unknown, options: { signal: AbortSignal; onProgress: (d: number, t: number) => void }) =>
        new Promise((_resolve, reject) => {
          options.onProgress(3, 12);
          options.signal.addEventListener("abort", () => reject(new DOMException("Génération annulée", "AbortError")));
        }),
    );
    renderMock(mockDb.equipments.slice(0, 12));
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    expect(await screen.findByText("3/12", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(await screen.findByText("Génération annulée")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText("inactif")).toBeInTheDocument();
  });

  it("un échec de composition : message d'erreur, aucun fichier", async () => {
    build.mockRejectedValue(new Error("boom"));
    renderMock([mockDb.equipments[0]!]);
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    expect(await screen.findByText("Le PDF n'a pas pu être produit")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("double clic : un seul travail à la fois", async () => {
    let release!: () => void;
    build.mockImplementation(() => new Promise((resolve) => (release = () => resolve(new Blob(["%PDF-"])))));
    renderMock([mockDb.equipments[0]!]);
    await userEvent.dblClick(screen.getByRole("button", { name: "Produire" }));
    await waitFor(() => expect(build).toHaveBeenCalledTimes(1), SLOW);
    release();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), SLOW);
    expect(build).toHaveBeenCalledTimes(1);
  });
});

describe("fiche PDF depuis l'écran d'un équipement", () => {
  it("mode mock : le bouton produit la fiche de l'équipement affiché", async () => {
    const e = mockDb.equipments[1]!;
    render(
      <ThemeProvider>
        <ToastProvider>
          <MockDataProvider delayMs={0}>
            <MemoryRouter initialEntries={[`/equipements/${e.id}`]}>
              <Routes>
                <Route path="/equipements/:id" element={<EquipmentDetailPage />} />
              </Routes>
            </MemoryRouter>
          </MockDataProvider>
        </ToastProvider>
      </ThemeProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Télécharger la fiche en PDF" }, SLOW));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), SLOW);
    expect(save.mock.calls[0]![1]).toBe(`fiche-${e.inventoryNumber}.pdf`);
  });
});

describe("historique lu par l'API", () => {
  const e = { ...mockDb.equipments[0]!, id: "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10" } as Equipment;

  it("une requête d'historique par équipement, triée du plus récent au plus ancien, 100 au plus", async () => {
    const { requests } = renderApi(<Harness equipments={[e]} />, {
      path: "/x",
      routePath: "/x",
      handlers: [routes({ "GET /assignments": () => okJson([]) })],
    });
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), SLOW);
    const query = requestsTo(requests, "GET", "/assignments")[0]!.query;
    expect(Object.fromEntries(query)).toEqual({ equipmentId: e.id, sortBy: "assignedAt", sortOrder: "desc", limit: "100" });
  });

  it("échec de lecture de l'historique : message d'erreur, aucun fichier", async () => {
    renderApi(<Harness equipments={[e]} />, { path: "/x", routePath: "/x", handlers: [routes({ "GET /assignments": () => apiError(500, "INTERNAL_ERROR", "x") })] });
    await userEvent.click(screen.getByRole("button", { name: "Produire" }));
    expect(await screen.findByText("Le PDF n'a pas pu être produit", {}, SLOW)).toBeInTheDocument();
    expect(build).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
