import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicSheet } from "../../data/types";
import assigned from "../../test/fixtures/api/public-sheet-assigned.json";
import free from "../../test/fixtures/api/public-sheet-free.json";
import { apiError, okJson, renderApi, requestsTo, routes } from "../../test/apiHarness";
import { Route } from "react-router-dom";
import PublicEquipmentPage from "./PublicEquipmentPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (fiche publique), typées.
const sheet = assigned.data as PublicSheet;
const freeSheet = free.data as PublicSheet;
const ID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";

function open(options: { anonymous?: boolean; handler?: Parameters<typeof routes>[0]; id?: string } = {}) {
  return renderApi(<PublicEquipmentPage />, {
    path: `/e/${options.id ?? ID}`,
    routePath: "/e/:id",
    anonymous: options.anonymous,
    extraRoutes: <Route path="/equipements/:id" element={<p>fiche complète</p>} />,
    handlers: [routes(options.handler ?? { [`GET /public/equipments/${ID}`]: () => okJson(sheet) })],
  });
}

describe("fiche ouverte par le QR code (contre l'API)", () => {
  it("un visiteur sans compte voit la fiche publique, sans appel authentifié", async () => {
    const { requests } = open({ anonymous: true });
    expect(await screen.findByRole("heading", { level: 1, name: sheet.name }, SLOW)).toBeInTheDocument();
    expect(screen.getByText(sheet.inventoryNumber)).toBeInTheDocument();
    expect(screen.getByText(sheet.serialNumber)).toBeInTheDocument();
    expect(screen.getByText(sheet.assignee!.name!)).toBeInTheDocument();
    expect(requestsTo(requests, "GET", `/public/equipments/${ID}`)).toHaveLength(1);
    // Aucun champ interne : ni prix, ni fournisseur, ni notes, ni historique.
    expect(document.body).not.toHaveTextContent(/Prix|Fournisseur|Notes|Historique/);
  });

  it("visiteur : invitation à se connecter (retour sur la fiche complète), pas de lien direct", async () => {
    open({ anonymous: true });
    await screen.findByRole("heading", { level: 1 }, SLOW);
    const login = screen.getByRole("link", { name: "Se connecter" });
    expect(login).toHaveAttribute("href", expect.stringContaining("/connexion"));
    expect(decodeURIComponent(login.getAttribute("href")!)).toContain(`/equipements/${ID}`);
    expect(screen.queryByRole("link", { name: "Ouvrir la fiche complète" })).not.toBeInTheDocument();
  });

  it("utilisateur connecté : lien vers la fiche complète", async () => {
    open();
    expect(await screen.findByRole("link", { name: "Ouvrir la fiche complète" }, SLOW)).toHaveAttribute("href", `/equipements/${ID}`);
    expect(screen.queryByRole("link", { name: "Se connecter" })).not.toBeInTheDocument();
  });

  it("équipement non affecté et données absentes : « Personne » et « Non renseigné », mise en page intacte", async () => {
    open({ handler: { [`GET /public/equipments/${ID}`]: () => okJson({ ...freeSheet, brand: null, model: null, location: null, commissionedAt: null, warrantyEndDate: null }) } });
    await screen.findByRole("heading", { level: 1 }, SLOW);
    expect(screen.getByText("Personne (non affecté)")).toBeInTheDocument();
    expect(screen.getAllByText("Non renseigné").length).toBeGreaterThanOrEqual(4);
  });

  it("identifiant inconnu (404) ou mal formé : le même message « Fiche introuvable »", async () => {
    open({ handler: { [`GET /public/equipments/${ID}`]: () => apiError(404, "PUBLIC_SHEET_NOT_FOUND", "Fiche introuvable") } });
    expect(await screen.findByRole("heading", { level: 1, name: "Fiche introuvable" }, SLOW)).toBeInTheDocument();
  });

  it("identifiant mal formé dans l'adresse : même message", async () => {
    open({ id: "pas-un-uuid", handler: { "GET /public/equipments/pas-un-uuid": () => apiError(404, "PUBLIC_SHEET_NOT_FOUND", "Fiche introuvable") } });
    expect(await screen.findByRole("heading", { level: 1, name: "Fiche introuvable" }, SLOW)).toBeInTheDocument();
  });

  it("panne du serveur : état d'erreur avec « Réessayer », pas « introuvable »", async () => {
    open({ handler: { [`GET /public/equipments/${ID}`]: () => apiError(500, "INTERNAL_ERROR", "x") } });
    expect(await screen.findByText("La fiche n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText("Fiche introuvable")).not.toBeInTheDocument();
  });
});
