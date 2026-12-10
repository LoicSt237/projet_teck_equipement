import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Equipment, InventoryDetail } from "../../data/types";
import assignedFixture from "../../test/fixtures/api/equipment-assigned.json";
import freeFixture from "../../test/fixtures/api/equipment-free.json";
import inventoriesFixture from "../../test/fixtures/api/inventories.json";
import inventoryFixture from "../../test/fixtures/api/inventory-detail.json";
import assignmentsOfAssigned from "../../test/fixtures/api/assignments-of-assigned.json";
import { apiError, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import ScannerPage from "./ScannerPage";

// La caméra est remplacée par un faux lecteur : un bouton par code « présenté ». Le vrai composant est testé à part.
vi.mock("../../components/scanner/QrScanner", () => ({
  QrScanner: ({ onScan, paused }: { onScan: (text: string) => void; paused?: boolean }) => (
    <div>
      <p>{paused ? "lecture suspendue" : "lecture active"}</p>
      <button type="button" onClick={() => onScan(window.__scan ?? "")}>
        Présenter le code
      </button>
    </div>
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
  window.__scan = undefined;
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API, typées.
const assigned = assignedFixture.data as Equipment;
const free = freeFixture.data as Equipment;
const campaign = inventoryFixture.data as InventoryDetail;
const campaignList = inventoriesFixture.data;
const alreadyFound = campaign.items.find((i) => i.found)!;
const toFind = campaign.items.find((i) => !i.found)!;
type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

function open(handlers: Handler[] = [], role?: Role) {
  return renderApi(<ScannerPage />, {
    path: "/scanner",
    routePath: "/scanner",
    role,
    extraRoutes: <Route path="/equipements/:id" element={<p>fiche complète</p>} />,
    handlers: [
      ...handlers,
      routes({
        "GET /inventories": () => okJson(campaignList, pageMeta(1, 100, campaignList.length)),
        [`GET /inventories/${campaign.id}`]: () => okJson(campaign),
        [`GET /equipments/${assigned.id}`]: () => okJson(assigned),
        [`GET /equipments/${free.id}`]: () => okJson(free),
        [`GET /equipments/by-inventory-number/${assigned.inventoryNumber}`]: () => okJson(assigned),
        [`GET /equipments/by-inventory-number/${free.inventoryNumber}`]: () => okJson(free),
        "GET /assignments": () => okJson(assignmentsOfAssigned.data.slice(0, 1), pageMeta(1, 1, 1)),
      }),
    ],
  });
}

const scan = async (text: string) => {
  window.__scan = text;
  await userEvent.click(screen.getByRole("button", { name: "Présenter le code" }));
};
const type = async (text: string) => {
  await userEvent.type(screen.getByLabelText("Numéro d'inventaire"), `${text}{Enter}`);
};
const recent = () => screen.getByRole("list", { name: "Derniers scans" });

describe("scan simple contre l'API", () => {
  it("saisie du numéro : l'équipement est retrouvé par son numéro et son résumé s'affiche, avec le lien vers la fiche", async () => {
    const { requests } = open();
    await type(free.inventoryNumber.toLowerCase());
    expect(await screen.findByRole("heading", { name: free.name }, SLOW)).toBeInTheDocument();
    // Le numéro est normalisé avant l'envoi (casse et zéros tolérés à la saisie).
    expect(requestsTo(requests, "GET", `/equipments/by-inventory-number/${free.inventoryNumber}`)).toHaveLength(1);
    expect(screen.getByText("Personne (non affecté)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir la fiche complète" })).toHaveAttribute("href", `/equipements/${free.id}`);
  });

  it("le numéro saisi sans préfixe (« 20 ») est lu comme INV-0020", async () => {
    const { requests } = open();
    await type("20");
    await screen.findByRole("heading", { name: free.name }, SLOW);
    expect(requestsTo(requests, "GET", "/equipments/by-inventory-number/INV-0020")).toHaveLength(1);
  });

  it("QR code (adresse de la fiche) : équipement lu par identifiant, détenteur affiché", async () => {
    const { requests } = open();
    await scan(`https://parc.exemple.cm/e/${assigned.id}`);
    expect(await screen.findByRole("heading", { name: assigned.name }, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "GET", `/equipments/${assigned.id}`)).toHaveLength(1);
    await waitFor(() => expect(screen.getByText(/\(utilisateur\)/)).toBeInTheDocument(), SLOW);
    expect(within(recent()).getByText(new RegExp(assigned.inventoryNumber))).toBeInTheDocument();
  });

  it("numéro inconnu (404) : « Équipement introuvable », le champ reste prêt", async () => {
    open([routes({ "GET /equipments/by-inventory-number/INV-9999": () => apiError(404, "EQUIPMENT_NOT_FOUND", "x") })]);
    await type("9999");
    expect(await within(recent()).findByText(/Équipement introuvable/, {}, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText("Numéro d'inventaire")).toHaveValue("");
  });

  it("code non reconnu : message sans appel réseau", async () => {
    const { requests } = open();
    await scan("bonjour");
    expect(await within(recent()).findByText(/Code non reconnu : « bonjour »/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "GET", "/equipments")).toHaveLength(0);
  });

  it("serveur injoignable : message distinct d'« introuvable »", async () => {
    open([
      (request) => {
        if (request.path.startsWith("/equipments/")) throw new TypeError("Failed to fetch");
        return undefined;
      },
    ]);
    await type("20");
    expect(await within(recent()).findByText(/serveur ne répond pas/, {}, SLOW)).toBeInTheDocument();
    expect(within(recent()).queryByText(/introuvable/)).not.toBeInTheDocument();
  });
});

describe("mode inventaire contre l'API", () => {
  /** Attend que la liste des campagnes soit chargée, puis choisit la campagne. */
  async function choose() {
    await screen.findByRole("option", { name: campaign.title }, SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Mode inventaire"), campaign.id);
  }

  async function inCampaign(handlers: Handler[] = [], role?: Role) {
    const utils = open(handlers, role);
    await choose();
    await screen.findByText(`${campaign.totals.found} / ${campaign.totals.total} équipements vérifiés`, {}, SLOW);
    return utils;
  }
  const itemEquipment = (item: { equipmentId: string; inventoryNumber: string | null }): Equipment => ({ ...free, id: item.equipmentId, inventoryNumber: item.inventoryNumber!, name: `Matériel ${item.inventoryNumber}` });
  const knows = (item: { equipmentId: string; inventoryNumber: string | null }) => routes({ [`GET /equipments/${item.equipmentId}`]: () => okJson(itemEquipment(item)) });

  it("le compteur « vérifiés / attendus » vient de la campagne", async () => {
    await inCampaign();
    expect(screen.getByRole("progressbar", { name: "Avancement du pointage" })).toHaveAttribute("aria-valuenow", String(campaign.totals.found));
  });

  it("scan d'un équipement de la campagne : PATCH trouvé, message de succès, campagne relue", async () => {
    const patch = vi.fn(() => okJson({ id: toFind.id, found: true }));
    const { requests } = await inCampaign([knows(toFind), routes({ [`PATCH /inventories/${campaign.id}/items/${toFind.id}`]: patch })]);
    const before = requestsTo(requests, "GET", `/inventories/${campaign.id}`).length;
    await scan(`https://x.test/e/${toFind.equipmentId}`);
    expect(await within(recent()).findByText(new RegExp(`${toFind.inventoryNumber} vérifié`), {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/inventories/${campaign.id}/items/${toFind.id}`)[0]!.body).toEqual({ found: true });
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    await waitFor(() => expect(requestsTo(requests, "GET", `/inventories/${campaign.id}`).length).toBeGreaterThan(before), SLOW);
  });

  it("localisation constatée : envoyée avec le pointage et rappelée dans le message", async () => {
    const { requests } = await inCampaign([knows(toFind), routes({ [`PATCH /inventories/${campaign.id}/items/${toFind.id}`]: () => okJson({}) })]);
    await userEvent.type(screen.getByLabelText("Localisation constatée (facultatif)"), "Salle B");
    await scan(toFind.equipmentId);
    expect(await within(recent()).findByText(/trouvé : Salle B/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/inventories/${campaign.id}/items/${toFind.id}`)[0]!.body).toEqual({ found: true, foundLocation: "Salle B" });
  });

  it("équipement déjà vérifié : signalé, aucune requête de pointage", async () => {
    const { requests } = await inCampaign([knows(alreadyFound)]);
    await scan(alreadyFound.equipmentId);
    expect(await within(recent()).findByText(/déjà vérifié/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/inventories/${campaign.id}/items/${alreadyFound.id}`)).toHaveLength(0);
  });

  it("équipement hors campagne : refusé avec un message, jamais ajouté", async () => {
    const outsider: Equipment = { ...free, id: "7a1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", inventoryNumber: "INV-9998", name: "Équipement hors campagne" };
    const { requests } = await inCampaign([routes({ [`GET /equipments/${outsider.id}`]: () => okJson(outsider) })]);
    await scan(outsider.id);
    expect(await within(recent()).findByText(/INV-9998 \(Équipement hors campagne\) ne fait pas partie de cette campagne : refusé/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/inventories/${campaign.id}/items`)).toHaveLength(0);
  });

  it("campagne clôturée entre-temps (409 INVENTORY_CLOSED) : message clair", async () => {
    await inCampaign([knows(toFind), routes({ [`PATCH /inventories/${campaign.id}/items/${toFind.id}`]: () => apiError(409, "INVENTORY_CLOSED", "clôturée") })]);
    await scan(toFind.equipmentId);
    expect(await within(recent()).findByText(/vient d'être clôturée/, {}, SLOW)).toBeInTheDocument();
  });

  it("campagne déjà clôturée au chargement : le scan est refusé sans requête de pointage", async () => {
    const closed = { ...campaign, status: "COMPLETED" as const };
    const { requests } = open([routes({ [`GET /inventories/${campaign.id}`]: () => okJson(closed), [`GET /equipments/${toFind.equipmentId}`]: () => okJson(itemEquipment(toFind)) })]);
    await choose();
    await screen.findByRole("progressbar", {}, SLOW);
    await scan(toFind.equipmentId);
    expect(await within(recent()).findByText(/est clôturée/, {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", `/inventories/${campaign.id}/items/${toFind.id}`)).toHaveLength(0);
  });

  it("la lecture est suspendue pendant le traitement d'un scan", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    open([routes({ [`GET /equipments/${free.id}`]: async () => (await gate, okJson(free)) })]);
    await scan(free.id);
    expect(await screen.findByText("lecture suspendue", {}, SLOW)).toBeInTheDocument();
    release();
    await screen.findByRole("heading", { name: free.name }, SLOW);
    expect(screen.getByText("lecture active")).toBeInTheDocument();
  });

  it("un employé consulte (scan simple) mais ne voit pas le mode inventaire", async () => {
    open([], "EMPLOYE");
    await screen.findByLabelText("Numéro d'inventaire", {}, SLOW);
    expect(screen.queryByLabelText("Mode inventaire")).not.toBeInTheDocument();
    await type(free.inventoryNumber);
    expect(await screen.findByRole("heading", { name: free.name }, SLOW)).toBeInTheDocument();
  });
});
