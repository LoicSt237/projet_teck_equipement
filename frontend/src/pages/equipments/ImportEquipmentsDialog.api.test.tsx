import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Equipment } from "../../data/types";
import categoriesFixture from "../../test/fixtures/api/categories.json";
import equipmentsFixture from "../../test/fixtures/api/equipments-page.json";
import rejectedFixture from "../../test/fixtures/api/import-rejected.json";
import previewFixture from "../../test/fixtures/api/import-preview.json";
import { apiError, json, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import EquipmentsPage from "./EquipmentsPage";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (aperçu et refus enregistrés sur l'API locale).
const equipments = equipmentsFixture.data as Equipment[];
const categories = categoriesFixture.data as Category[];
const preview = previewFixture.data;

type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

async function open(handlers: Handler[] = [], role?: Role) {
  const utils = renderApi(<EquipmentsPage />, {
    path: "/equipements",
    routePath: "/equipements",
    role,
    handlers: [
      ...handlers,
      routes({
        "GET /equipments": () => okJson(equipments, pageMeta(1, 20, 41)),
        "GET /categories": () => okJson(categories, pageMeta(1, 100, categories.length)),
        "POST /equipments/import/preview": () => okJson(preview),
      }),
    ],
  });
  await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
  return utils;
}
const csv = (name = "parc.csv") => new File(["Désignation,N° de série\nA,1"], name, { type: "text/csv" });
async function openDialog() {
  await userEvent.click(screen.getByRole("button", { name: "Importer" }));
  return screen.findByRole("dialog", { name: "Importer des équipements" }, SLOW);
}
async function analyse(dialog: HTMLElement, file = csv()) {
  await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), file);
  await userEvent.click(within(dialog).getByRole("button", { name: "Analyser le fichier" }));
  await within(dialog).findByText("Correspondance des colonnes", {}, SLOW);
}

describe("import d'équipements contre l'API", () => {
  it("fichier d'un autre format : refusé sans appel réseau, bouton d'analyse inactif", async () => {
    const { requests } = await open();
    const dialog = await openDialog();
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), new File(["x"], "parc.pdf"), { applyAccept: false });
    expect(await within(dialog).findByText(/Format non pris en charge/, {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Analyser le fichier" })).toBeDisabled();
    expect(requestsTo(requests, "POST", "/equipments/import/preview")).toHaveLength(0);
  });

  it("aperçu : fichier envoyé en multipart, colonnes reconnues préremplies, chiffres de l'API affichés", async () => {
    const { requests } = await open();
    const dialog = await openDialog();
    await analyse(dialog);
    expect(requestsTo(requests, "POST", "/equipments/import/preview")[0].body).toMatchObject({ file: { file: "parc.csv" } });
    expect(within(dialog).getByLabelText("Colonne « Désignation »")).toHaveValue("name");
    expect(within(dialog).getByLabelText("Colonne « N° de série »")).toHaveValue("serialNumber");
    expect(within(dialog).getByLabelText("Colonne « Lieu »")).toHaveValue("");
    expect(within(dialog).getByRole("status")).toHaveTextContent("3 équipements à créer sur 3 lignes");
    expect(within(dialog).getByRole("status")).toHaveTextContent("1 à compléter");
  });

  it("colonne associée deux fois : erreur sous la colonne et import bloqué", async () => {
    await open();
    const dialog = await openDialog();
    await analyse(dialog);
    await userEvent.selectOptions(within(dialog).getByLabelText("Colonne « Lieu »"), "name");
    expect(await within(dialog).findByText("Déjà associé à la colonne « Désignation ».", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Importer/ })).toBeDisabled();
  });

  it("import : fichier et correspondance (colonnes associées seulement) envoyés, résultat annoncé, liste relue", async () => {
    const post = vi.fn(() =>
      json(201, {
        success: true,
        data: { created: 3, ignoredRows: 0, headerRow: 1, assigned: 1, unassigned: [{ row: 4, assigneeName: "Jean Inconnu", reason: "Aucun utilisateur actif ne porte ce nom", equipmentCount: 1 }] },
      }),
    );
    const { requests } = await open([routes({ "POST /equipments/import": post })]);
    const before = requestsTo(requests, "GET", "/equipments").length;
    const dialog = await openDialog();
    await analyse(dialog);
    await userEvent.selectOptions(within(dialog).getByLabelText("Colonne « Lieu »"), "location");
    await userEvent.click(within(dialog).getByRole("button", { name: "Importer 3 équipements" }));
    expect(await within(dialog).findByText("3 équipements", { selector: "strong" }, SLOW)).toBeInTheDocument();
    const sent = requestsTo(requests, "POST", "/equipments/import")[0].body as Record<string, unknown>;
    expect(JSON.parse(String(sent.mapping))).toMatchObject({ Désignation: "name", "N° de série": "serialNumber", Lieu: "location" });
    expect(within(dialog).getByText(/Jean Inconnu/)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    await waitFor(() => expect(requestsTo(requests, "GET", "/equipments").length).toBeGreaterThan(before), SLOW);
  });

  it("refus de l'API (400 IMPORT_REJECTED) : lignes en erreur listées, rien n'est créé, on reste sur les colonnes", async () => {
    await open([routes({ "POST /equipments/import": () => json(400, rejectedFixture) })]);
    const dialog = await openDialog();
    await analyse(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: /^Importer/ }));
    expect(await within(dialog).findByText("Import refusé : rien n'a été enregistré", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText(/Numéro de série « DUP-1 » déjà présent ligne 2/)).toBeInTheDocument();
    expect(within(dialog).getByText("Correspondance des colonnes")).toBeInTheDocument();
  });

  it("aperçu avec des lignes en erreur : l'import est bloqué et les lignes sont listées", async () => {
    await open([routes({ "POST /equipments/import/preview": () => okJson({ ...preview, errors: [{ row: 3, message: "Numéro de série en double" }] }) })]);
    const dialog = await openDialog();
    await analyse(dialog);
    expect(within(dialog).getByText("1 ligne en erreur")).toBeInTheDocument();
    expect(within(dialog).getByText("Numéro de série en double")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Importer/ })).toBeDisabled();
  });

  it("fichier refusé par l'API (400 format) : message affiché, fichier conservé", async () => {
    await open([routes({ "POST /equipments/import/preview": () => apiError(400, "INVALID_FILE_FORMAT", "Format refusé : seuls les fichiers CSV (.csv) et Excel (.xlsx) sont acceptés") })]);
    const dialog = await openDialog();
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), csv());
    await userEvent.click(within(dialog).getByRole("button", { name: "Analyser le fichier" }));
    expect(await within(dialog).findByText(/Format refusé/, {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText("parc.csv")).toBeInTheDocument();
  });

  it("double clic sur « Analyser » : une seule requête", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = await open([routes({ "POST /equipments/import/preview": async () => (await gate, okJson(preview)) })]);
    const dialog = await openDialog();
    await userEvent.upload(within(dialog).getByLabelText("Fichier à importer"), csv());
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Analyser le fichier" }));
    release();
    await within(dialog).findByText("Correspondance des colonnes", {}, SLOW);
    expect(requestsTo(requests, "POST", "/equipments/import/preview")).toHaveLength(1);
  });

  it.each<Role>(["AUDITEUR", "EMPLOYE"])("%s ne voit ni « Importer » ni « Vider la liste »", async (role) => {
    await open([], role);
    expect(screen.queryByRole("button", { name: "Importer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vider la liste" })).not.toBeInTheDocument();
  });

  it("un responsable peut importer mais pas vider la liste (réservé à l'administrateur)", async () => {
    await open([], "RESPONSABLE");
    expect(screen.getByRole("button", { name: "Importer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vider la liste" })).not.toBeInTheDocument();
  });
});

describe("vider la liste des équipements", () => {
  it("l'administrateur confirme avec son mot de passe : POST /equipments/purge puis liste relue", async () => {
    const { requests } = await open([routes({ "POST /equipments/purge": () => okJson({ deletedCount: 41 }) })]);
    const before = requestsTo(requests, "GET", "/equipments").length;
    await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
    const dialog = await screen.findByRole("dialog", { name: "Vider la liste des équipements" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Votre mot de passe/), "Demo!2026pass");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vider la liste" }));
    expect(await screen.findByText("41 équipements supprimés", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments/purge")[0].body).toEqual({ password: "Demo!2026pass" });
    await waitFor(() => expect(requestsTo(requests, "GET", "/equipments").length).toBeGreaterThan(before), SLOW);
  });
});
