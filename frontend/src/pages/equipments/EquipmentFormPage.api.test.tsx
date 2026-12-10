import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Equipment, Supplier } from "../../data/types";
import categoriesFixture from "../../test/fixtures/api/categories.json";
import freeFixture from "../../test/fixtures/api/equipment-free.json";
import assignedFixture from "../../test/fixtures/api/equipment-assigned.json";
import suppliersFixture from "../../test/fixtures/api/suppliers.json";
import { apiError, created, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import { EditEquipmentPage, NewEquipmentPage } from "./EquipmentFormPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

const categories = categoriesFixture.data as Category[];
const suppliers = suppliersFixture.data as Supplier[];
const free = freeFixture.data as Equipment;
const assigned = assignedFixture.data as Equipment;

const references: Handler = routes({
  "GET /categories": () => okJson(categories, pageMeta(1, 100, categories.length)),
  "GET /suppliers": () => okJson(suppliers, pageMeta(1, 100, suppliers.length)),
});

function openNew(handlers: Handler[] = [], role?: "ADMIN" | "EMPLOYE") {
  return renderApi(<NewEquipmentPage />, {
    path: "/equipements/nouveau",
    routePath: "/equipements/nouveau",
    handlers: [...handlers, references],
    role,
    extraRoutes: (
      <>
        <Route path="/equipements" element={<p>page liste</p>} />
        <Route path="/equipements/:id" element={<p data-testid="fiche">page fiche</p>} />
      </>
    ),
  });
}
function openEdit(equipment: Equipment, handlers: Handler[] = []) {
  return renderApi(<EditEquipmentPage />, {
    path: `/equipements/${equipment.id}/modifier`,
    routePath: "/equipements/:id/modifier",
    handlers: [...handlers, routes({ [`GET /equipments/${equipment.id}`]: () => okJson(equipment) }), references],
    extraRoutes: <Route path="/equipements/:id" element={<p data-testid="fiche">page fiche</p>} />,
  });
}
const type = (label: RegExp | string, text: string) => userEvent.type(screen.getByLabelText(label), text, { delay: null });
const submit = () => screen.getByRole("button", { name: /Créer l'équipement|Enregistrer/ });

async function ready() {
  await screen.findByRole("heading", { level: 1 }, SLOW);
  await screen.findByRole("option", { name: categories[0].name }, SLOW);
}
async function fillMinimum(serial = "SN-NEUF-001") {
  await type(/^Nom/, "Portable de test");
  await type(/^Numéro de série/, serial);
  await userEvent.selectOptions(screen.getByLabelText(/^Catégorie/), categories[0].id);
}

describe("nouvel équipement contre l'API", () => {
  it("les catégories et fournisseurs proposés viennent de l'API", async () => {
    openNew();
    await ready();
    const category = screen.getByLabelText(/^Catégorie/);
    for (const c of categories) expect(category).toHaveTextContent(c.name);
    const supplier = screen.getByLabelText(/^Fournisseur/);
    for (const s of suppliers) expect(supplier).toHaveTextContent(s.name);
  });

  it("création : POST /equipments avec le corps attendu par l'API, puis ouverture de la fiche créée", async () => {
    const post = vi.fn(() => created({ ...free, id: "11111111-2222-4333-8444-555555555555", name: "Portable de test", serialNumber: "SN-NEUF-001" }));
    const { requests } = openNew([routes({ "POST /equipments": post })]);
    await ready();
    await fillMinimum();
    await type(/^Prix d'achat/, "850 000");
    await userEvent.click(submit());
    await waitFor(() => expect(screen.getByTestId("fiche")).toBeInTheDocument(), SLOW);
    expect(screen.getByTestId("where")).toHaveTextContent("/equipements/11111111-2222-4333-8444-555555555555");
    expect(requestsTo(requests, "POST", "/equipments")).toHaveLength(1);
    expect(requestsTo(requests, "POST", "/equipments")[0].body).toMatchObject({
      name: "Portable de test",
      serialNumber: "SN-NEUF-001",
      categoryId: categories[0].id,
      supplierId: null,
      brand: null,
      purchasePrice: 850000,
      status: "AVAILABLE",
      condition: "FONCTIONNEL",
    });
    expect(await screen.findByText("Équipement créé")).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("double clic sur « Créer l'équipement » : une seule création", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = openNew([routes({ "POST /equipments": async () => (await gate, created({ ...free, id: "11111111-2222-4333-8444-555555555555" })) })]);
    await ready();
    await fillMinimum();
    await userEvent.dblClick(submit());
    release();
    await screen.findByTestId("fiche", {}, SLOW);
    expect(requestsTo(requests, "POST", "/equipments")).toHaveLength(1);
  });

  it("la validation locale d'abord : aucun envoi tant qu'un champ obligatoire manque", async () => {
    const { requests } = openNew();
    await ready();
    await userEvent.click(submit());
    expect(await screen.findByText("Saisissez le nom de l'équipement.")).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments")).toHaveLength(0);
  });

  it("numéro de série déjà pris : erreur sous le champ, focus, lien vers la fiche existante, saisies conservées", async () => {
    openNew([
      routes({
        "POST /equipments": () => apiError(409, "SERIAL_NUMBER_ALREADY_EXISTS", "Ce numéro de série existe déjà"),
        "GET /equipments": () => okJson([free], pageMeta(1, 10, 1)),
      }),
    ]);
    await ready();
    await fillMinimum(free.serialNumber);
    await userEvent.click(submit());
    expect(await screen.findByText("Ce numéro de série est déjà utilisé par un autre équipement.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Numéro de série/)).toHaveFocus());
    expect(screen.getByRole("link", { name: `Voir la fiche de « ${free.name} »` })).toHaveAttribute("href", `/equipements/${free.id}`);
    expect(screen.getByLabelText(/^Nom/)).toHaveValue("Portable de test");
  });

  it("erreur de validation du serveur : le message apparaît sous le bon champ", async () => {
    openNew([routes({ "POST /equipments": () => apiError(400, "VALIDATION_ERROR", "Données invalides", [{ field: "body.location", message: "Emplacement refusé par le serveur" }]) })]);
    await ready();
    await fillMinimum();
    await userEvent.click(submit());
    expect(await screen.findByText("Emplacement refusé par le serveur")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Emplacement/)).toHaveFocus());
  });

  it("catégorie supprimée entre-temps (400 sur categoryId) : message sous la catégorie", async () => {
    openNew([routes({ "POST /equipments": () => apiError(400, "VALIDATION_ERROR", "Données invalides", [{ field: "body.categoryId", message: "Catégorie introuvable" }]) })]);
    await ready();
    await fillMinimum();
    await userEvent.click(submit());
    expect(await screen.findByText("Catégorie introuvable")).toBeInTheDocument();
  });

  it("serveur injoignable : message général, saisies conservées, nouvel essai possible", async () => {
    let calls = 0;
    openNew([
      (request) => {
        if (request.method !== "POST") return undefined;
        calls += 1;
        if (calls === 1) throw new TypeError("Failed to fetch");
        return created({ ...free, id: "11111111-2222-4333-8444-555555555555" });
      },
    ]);
    await ready();
    await fillMinimum();
    await userEvent.click(submit());
    expect(await screen.findByText("Serveur injoignable")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue("Portable de test");
    await userEvent.click(submit());
    await screen.findByTestId("fiche", {}, SLOW);
  });

  it("erreur 500 : message général sans détail technique", async () => {
    openNew([routes({ "POST /equipments": () => apiError(500, "INTERNAL_ERROR", "ECONNREFUSED 127.0.0.1:5432") })]);
    await ready();
    await fillMinimum();
    await userEvent.click(submit());
    expect(await screen.findByText("Une erreur est survenue")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("ECONNREFUSED");
  });

  it("l'aperçu ?etat=erreur est ignoré en mode api", async () => {
    renderApi(<NewEquipmentPage />, {
      path: "/equipements/nouveau?etat=erreur",
      routePath: "/equipements/nouveau",
      handlers: [routes({ "POST /equipments": () => created({ ...free, id: "11111111-2222-4333-8444-555555555555" }) }), references],
      extraRoutes: <Route path="/equipements/:id" element={<p data-testid="fiche">page fiche</p>} />,
    });
    await ready();
    await fillMinimum();
    await userEvent.click(submit());
    await screen.findByTestId("fiche", {}, SLOW);
  });

  it("listes de référence en échec : alerte avec « Réessayer », qui les recharge", async () => {
    let fail = true;
    renderApi(<NewEquipmentPage />, {
      path: "/equipements/nouveau",
      routePath: "/equipements/nouveau",
      handlers: [
        routes({
          "GET /categories": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(categories, pageMeta(1, 100, categories.length))),
          "GET /suppliers": () => okJson(suppliers, pageMeta(1, 100, suppliers.length)),
        }),
      ],
    });
    expect(await screen.findByText("Les catégories ou les fournisseurs n'ont pas pu être chargés", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("option", { name: categories[0].name }, SLOW);
    expect(screen.queryByText("Les catégories ou les fournisseurs n'ont pas pu être chargés")).not.toBeInTheDocument();
  });
});

describe("modification contre l'API", () => {
  it("le formulaire est prérempli avec la fiche réelle, les dates au format du champ date", async () => {
    openEdit(free);
    await ready();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue(free.name);
    expect(screen.getByLabelText(/^Numéro de série/)).toHaveValue(free.serialNumber);
    expect(screen.getByLabelText("Date d'achat")).toHaveValue(free.purchaseDate!.slice(0, 10));
  });

  it("enregistre avec PATCH /equipments/:id, relit les écrans et revient à la fiche", async () => {
    const patch = vi.fn(() => okJson({ ...free, name: "Nouveau nom" }));
    const { requests } = openEdit(free, [routes({ [`PATCH /equipments/${free.id}`]: patch })]);
    await ready();
    await userEvent.clear(screen.getByLabelText(/^Nom/));
    await type(/^Nom/, "Nouveau nom");
    await userEvent.click(submit());
    await screen.findByTestId("fiche", {}, SLOW);
    expect(screen.getByTestId("where")).toHaveTextContent(`/equipements/${free.id}`);
    const body = requestsTo(requests, "PATCH", `/equipments/${free.id}`)[0].body as Record<string, unknown>;
    expect(body.name).toBe("Nouveau nom");
    expect(body).not.toHaveProperty("status"); // statut inchangé : non renvoyé
    expect(await screen.findByText("Modifications enregistrées")).toBeInTheDocument();
  });

  it("changer le statut l'envoie", async () => {
    const { requests } = openEdit(free, [routes({ [`PATCH /equipments/${free.id}`]: () => okJson({ ...free, status: "IN_MAINTENANCE" }) })]);
    await ready();
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "IN_MAINTENANCE");
    await userEvent.click(submit());
    await screen.findByTestId("fiche", {}, SLOW);
    expect((requestsTo(requests, "PATCH", `/equipments/${free.id}`)[0].body as { status: string }).status).toBe("IN_MAINTENANCE");
  });

  it("équipement affecté : statut verrouillé et non renvoyé", async () => {
    const { requests } = openEdit(assigned, [routes({ [`PATCH /equipments/${assigned.id}`]: () => okJson(assigned) })]);
    await ready();
    expect(screen.getByLabelText("Statut")).toBeDisabled();
    await userEvent.click(submit());
    await screen.findByTestId("fiche", {}, SLOW);
    expect(requestsTo(requests, "PATCH", `/equipments/${assigned.id}`)[0].body).not.toHaveProperty("status");
  });

  it("équipement introuvable (404) ou lien mal formé (400) : « Équipement introuvable »", async () => {
    renderApi(<EditEquipmentPage />, {
      path: "/equipements/abc/modifier",
      routePath: "/equipements/:id/modifier",
      handlers: [routes({ "GET /equipments/abc": () => apiError(400, "VALIDATION_ERROR", "Données invalides") }), references],
    });
    expect(await screen.findByText("Équipement introuvable", {}, SLOW)).toBeInTheDocument();
  });

  it("numéro de série pris par un autre équipement lors d'une modification : erreur sous le champ", async () => {
    openEdit(free, [
      routes({
        [`PATCH /equipments/${free.id}`]: () => apiError(409, "SERIAL_NUMBER_ALREADY_EXISTS", "Ce numéro de série existe déjà"),
        "GET /equipments": () => okJson([assigned], pageMeta(1, 10, 1)),
      }),
    ]);
    await ready();
    await userEvent.clear(screen.getByLabelText(/^Numéro de série/));
    await type(/^Numéro de série/, assigned.serialNumber);
    await userEvent.click(submit());
    expect(await screen.findByText("Ce numéro de série est déjà utilisé par un autre équipement.")).toBeInTheDocument();
  });
});
