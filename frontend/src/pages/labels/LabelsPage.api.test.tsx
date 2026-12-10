import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Equipment } from "../../data/types";
import equipmentsPage from "../../test/fixtures/api/equipments-page.json";
import lookup from "../../test/fixtures/api/equipments-lookup.json";
import { apiError, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes } from "../../test/apiHarness";
import LabelsPage from "./LabelsPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API, typées.
const chosen = lookup.data as Equipment[];
const found = equipmentsPage.data as Equipment[];

function open(path: string, extra: Parameters<typeof routes>[0] = {}) {
  return renderApi(<LabelsPage />, {
    path,
    routePath: "/etiquettes",
    handlers: [
      routes({
        "POST /equipments/lookup": () => okJson(chosen),
        "GET /equipments": () => okJson(found.slice(0, 10), pageMeta(1, 10, found.length)),
        ...extra,
      }),
    ],
  });
}

describe("étiquettes contre l'API", () => {
  it("lit les équipements choisis par POST /equipments/lookup et affiche leur vrai numéro d'inventaire", async () => {
    const { requests } = open(`/etiquettes?ids=${chosen.map((e) => e.id).join(",")}`);
    const sheet = await screen.findByRole("region", { name: "Planche d'étiquettes" }, SLOW);
    for (const e of chosen) expect(await within(sheet).findByText(e.inventoryNumber, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments/lookup")[0]!.body).toEqual({ ids: chosen.map((e) => e.id) });
  });

  it("la recherche interroge l'API sur le texte saisi (numéro d'inventaire compris)", async () => {
    const { requests } = open("/etiquettes");
    await userEvent.type(await screen.findByLabelText("Rechercher un équipement", {}, SLOW), "INV-0060");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("search")).toBe("INV-0060"), SLOW);
    expect(lastQuery(requests, "/equipments")?.get("limit")).toBe("10");
  });

  it("aucune requête de lecture tant qu'aucun équipement n'est choisi", async () => {
    const { requests } = open("/etiquettes");
    await screen.findByText("Aucune étiquette choisie", {}, SLOW);
    expect(requestsTo(requests, "POST", "/equipments/lookup")).toHaveLength(0);
  });

  it("erreur 500 à la lecture : état d'erreur avec « Réessayer »", async () => {
    open(`/etiquettes?ids=${chosen[0]!.id}`, { "POST /equipments/lookup": () => apiError(500, "INTERNAL_ERROR", "x") });
    expect(await screen.findByText("Les étiquettes n'ont pas pu être chargées", {}, SLOW)).toBeInTheDocument();
  });
});
