import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import PublicEquipmentPage from "./PublicEquipmentPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderAt(id: string) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[`/e/${id}`]}>
            <Routes>
              <Route path="/e/:id" element={<PublicEquipmentPage />} />
            </Routes>
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("fiche publique (données fictives)", () => {
  it("affiche la fiche d'un équipement affecté avec son détenteur et son numéro d'inventaire", async () => {
    const assignment = mockDb.assignments.find((a) => a.status === "ACTIVE")!;
    const equipment = mockDb.equipments.find((e) => e.id === assignment.equipmentId)!;
    renderAt(equipment.id);
    expect(await screen.findByRole("heading", { level: 1, name: equipment.name }, SLOW)).toBeInTheDocument();
    expect(screen.getByText(equipment.inventoryNumber)).toBeInTheDocument();
    expect(screen.getByText(assignment.assigneeName!)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir la fiche complète" })).toHaveAttribute("href", `/equipements/${equipment.id}`);
  });

  it("identifiant inconnu : « Fiche introuvable »", async () => {
    renderAt("3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10");
    expect(await screen.findByRole("heading", { level: 1, name: "Fiche introuvable" }, SLOW)).toBeInTheDocument();
  });
});
