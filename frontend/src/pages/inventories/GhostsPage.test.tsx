import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeGhosts } from "../../data/ghosts";
import { ToastProvider } from "../../components/ui/Toast";
import { NOW } from "../../data/mock/helpers";
import { MockDataProvider } from "../../data/providers";
import type { Assignment, Equipment, InventoryDetail, InventoryItem } from "../../data/types";
import { apiError, okJson, renderApi, routes } from "../../test/apiHarness";
import { ThemeProvider } from "../../theme/ThemeProvider";
import GhostsPage from "./GhostsPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// ---- règle de calcul (mêmes règles que l'API)
const DAY = 86_400_000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const equipment = (id: string, extra: Partial<Equipment> = {}) => ({ id, name: `Matériel ${id}`, serialNumber: `SN-${id}`, inventoryNumber: `INV-000${id}`, status: "AVAILABLE", location: null, createdAt: iso(400), ...extra }) as Equipment;
const line = (equipmentId: string, found: boolean, checkedDaysAgo: number | null = null) => ({ id: `${equipmentId}-${found}-${checkedDaysAgo}`, equipmentId, found, checkedAt: checkedDaysAgo === null ? null : iso(checkedDaysAgo) }) as InventoryItem;
const campaign = (id: string, endedDaysAgo: number, items: InventoryItem[]) => ({ id, status: "COMPLETED", startedAt: iso(endedDaysAgo + 1), endedAt: iso(endedDaysAgo), items }) as InventoryDetail;
const held = (equipmentId: string, daysAgo: number) => ({ equipmentId, status: "ACTIVE", assignedAt: iso(daysAgo) }) as Assignment;

describe("calcul des équipements à surveiller", () => {
  it("introuvable aux deux dernières campagnes clôturées", () => {
    const result = computeGhosts([equipment("1"), equipment("2")], [], [campaign("a", 120, [line("1", false), line("2", true, 120)]), campaign("b", 30, [line("1", false), line("2", true, 30)])], NOW);
    expect(result.map((g) => [g.equipmentId, g.reason])).toEqual([["1", "MISSING_TWICE"]]);
  });

  it("une absence isolée, ou suivie d'une présence, ne suffit pas", () => {
    const result = computeGhosts([equipment("1"), equipment("2")], [], [campaign("a", 120, [line("1", true, 120), line("2", false)]), campaign("b", 30, [line("1", false), line("2", true, 30)])], NOW);
    expect(result).toEqual([]);
  });

  it("retrouvé depuis (pointage trouvé plus récent que les absences) : plus signalé", () => {
    const result = computeGhosts([equipment("1")], [], [campaign("a", 120, [line("1", false)]), campaign("b", 60, [line("1", false)]), campaign("c", 5, [line("1", true, 5)])], NOW);
    expect(result).toEqual([]);
  });

  it("affecté et non vérifié depuis plus de 6 mois ; récent ou retiré : pas signalé", () => {
    const stale = equipment("1", { status: "ASSIGNED", createdAt: iso(500) });
    const recent = equipment("2", { status: "ASSIGNED", createdAt: iso(500) });
    const retired = equipment("3", { status: "RETIRED", createdAt: iso(500) });
    const result = computeGhosts([stale, recent, retired], [held("1", 300), held("2", 20), held("3", 300)], [], NOW);
    expect(result.map((g) => [g.equipmentId, g.reason])).toEqual([["1", "NOT_VERIFIED"]]);
    expect(result[0]!.monthsSinceVerified).toBeGreaterThanOrEqual(9);
  });

  it("une vérification récente remet le compteur à zéro ; le délai est réglable", () => {
    const e = equipment("1", { status: "ASSIGNED", createdAt: iso(500) });
    const verified = campaign("a", 40, [line("1", true, 40)]);
    expect(computeGhosts([e], [held("1", 300)], [verified], NOW, 6)).toEqual([]);
    expect(computeGhosts([e], [held("1", 300)], [verified], NOW, 1)).toHaveLength(1);
  });

  it("introuvables avant non vérifiés", () => {
    const lost = equipment("1");
    const stale = equipment("2", { status: "ASSIGNED", createdAt: iso(900) });
    const result = computeGhosts([stale, lost], [held("2", 800)], [campaign("a", 120, [line("1", false)]), campaign("b", 30, [line("1", false)])], NOW);
    expect(result.map((g) => g.equipmentId)).toEqual(["1", "2"]);
  });
});

// ---- écran
function renderMock() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={["/inventaires/fantomes"]}>
            <GhostsPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("écran « équipements à surveiller »", () => {
  it("données fictives : titre de niveau 1, tableau ou état vide, et filtres", async () => {
    renderMock();
    expect(await screen.findByRole("heading", { level: 1, name: "Équipements à surveiller" }, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText("Motif")).toBeInTheDocument();
    expect(screen.getByLabelText("Sans vérification depuis")).toBeInTheDocument();
  });

  const ghost = { equipmentId: "e1", name: "Portable perdu", serialNumber: "SN-1", inventoryNumber: "INV-0007", location: "Bureau 4", reason: "MISSING_TWICE", missedInventories: 2, lastVerifiedAt: null, monthsSinceVerified: 9 };
  const stale = { ...ghost, equipmentId: "e2", name: "Écran ancien", inventoryNumber: "INV-0008", reason: "NOT_VERIFIED", missedInventories: 0, lastVerifiedAt: "2026-01-10T00:00:00.000Z", monthsSinceVerified: 10 };

  it("API : liste avec motifs, n° d'inventaire et lien vers la fiche ; délai transmis ; filtre par motif", async () => {
    const { requests } = renderApi(<GhostsPage />, { path: "/inventaires/fantomes", routePath: "/inventaires/fantomes", handlers: [routes({ "GET /inventories/ghosts": () => okJson([ghost, stale]) })] });
    expect(await screen.findByRole("link", { name: "Portable perdu" }, SLOW)).toHaveAttribute("href", "/equipements/e1");
    expect(screen.getByText("Introuvable aux 2 derniers inventaires")).toBeInTheDocument();
    expect(screen.getByText("Non vérifié depuis 10 mois")).toBeInTheDocument();
    expect(screen.getByText("Jamais")).toBeInTheDocument();
    expect(requests.at(-1)!.query.get("months")).toBe("6");

    await userEvent.selectOptions(screen.getByLabelText("Motif"), "NOT_VERIFIED");
    expect(screen.queryByRole("link", { name: "Portable perdu" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Écran ancien" })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Sans vérification depuis"), "12");
    await waitFor(() => expect(requests.at(-1)!.query.get("months")).toBe("12"), SLOW);
  });

  it("API : aucun équipement à surveiller → état vide explicite", async () => {
    renderApi(<GhostsPage />, { path: "/inventaires/fantomes", routePath: "/inventaires/fantomes", handlers: [routes({ "GET /inventories/ghosts": () => okJson([]) })] });
    expect(await screen.findByText("Aucun équipement à surveiller", {}, SLOW)).toBeInTheDocument();
  });

  it("API : erreur 500 → « Réessayer »", async () => {
    renderApi(<GhostsPage />, { path: "/inventaires/fantomes", routePath: "/inventaires/fantomes", handlers: [routes({ "GET /inventories/ghosts": () => apiError(500, "INTERNAL_ERROR", "x") })] });
    expect(await screen.findByText("La liste n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
  });
});
