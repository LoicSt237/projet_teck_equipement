import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Equipment, Inventory, InventoryDetail } from "../../data/types";
import availableFixture from "../../test/fixtures/api/equipments-available.json";
import detailFixture from "../../test/fixtures/api/inventory-detail.json";
import departmentsFixture from "../../test/fixtures/api/departments.json";
import listFixture from "../../test/fixtures/api/inventories.json";
import { apiError, created, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import InventoriesPage from "./InventoriesPage";
import InventoryDetailPage from "./InventoryDetailPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration), typées.
const inventories = listFixture.data as Inventory[];
const detail = detailFixture.data as InventoryDetail;
const equipments = availableFixture.data as Equipment[];

type Role = "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE";

describe("liste des campagnes contre l'API", () => {
  function openList(handlers: Handler[] = [], role?: Role) {
    return renderApi(<InventoriesPage />, {
      path: "/inventaires",
      routePath: "/inventaires",
      role,
      handlers: [...handlers, routes({ "GET /inventories": () => okJson(inventories, pageMeta(1, 20, inventories.length)) })],
      extraRoutes: <Route path="/inventaires/:id" element={<p data-testid="detail">détail de la campagne</p>} />,
    });
  }
  const ready = () => screen.findByRole("table", { name: "Campagnes d'inventaire" }, SLOW);

  it("affiche les campagnes de l'API avec leur avancement réel", async () => {
    openList();
    const table = await ready();
    expect(within(table).getByText(inventories[0].title)).toBeInTheDocument();
    expect(within(table).getByText(`${inventories[0].totals.found} sur ${inventories[0].totals.total} équipements retrouvés`)).toBeInTheDocument();
  });

  it("première requête : onglet « En cours », plus récentes d'abord", async () => {
    const { requests } = openList();
    await ready();
    expect(Object.fromEntries(lastQuery(requests, "/inventories")!)).toEqual({ status: "IN_PROGRESS", sortBy: "startedAt", sortOrder: "desc", page: "1", limit: "20" });
  });

  it("les onglets demandent le bon statut", async () => {
    const { requests } = openList();
    await ready();
    await userEvent.click(screen.getByRole("tab", { name: "Clôturées" }));
    await waitFor(() => expect(lastQuery(requests, "/inventories")?.get("status")).toBe("COMPLETED"), SLOW);
  });

  it("créer une campagne : POST /inventories avec le titre, puis ouverture de la campagne pour y ajouter des équipements", async () => {
    const post = vi.fn(() => created({ ...inventories[0], id: "11111111-2222-4333-8444-555555555555", title: "Inventaire 2027" }));
    const { requests } = openList([routes({ "POST /inventories": post })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle campagne d'inventaire" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Titre/), "Inventaire 2027");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la campagne" }));
    await screen.findByTestId("detail", {}, SLOW);
    expect(requestsTo(requests, "POST", "/inventories")[0].body).toEqual({ title: "Inventaire 2027" });
    expect(screen.getByTestId("where")).toHaveTextContent("/inventaires/11111111-2222-4333-8444-555555555555");
    expect(await screen.findByText("Campagne créée")).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("créer une campagne pour un service : departmentId envoyé, nombre d'équipements attendus annoncé", async () => {
    const dept = departmentsFixture.data[0]!;
    const post = vi.fn(() => created({ ...inventories[0], id: "11111111-2222-4333-8444-555555555555", departmentId: dept.id, totals: { ...inventories[0]!.totals, total: 45, found: 0, missing: 45 } }));
    const { requests } = openList([routes({ "POST /inventories": post, "GET /departments": () => okJson(departmentsFixture.data, pageMeta(1, 100, departmentsFixture.data.length)) })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle campagne d'inventaire" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Titre/), "Inventaire Direction");
    await within(dialog).findByRole("option", { name: dept.name }, SLOW);
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Service/), dept.id);
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la campagne" }));
    await screen.findByTestId("detail", {}, SLOW);
    expect(requestsTo(requests, "POST", "/inventories")[0].body).toEqual({ title: "Inventaire Direction", departmentId: dept.id });
    expect(await screen.findByText(/45 équipements attendus/)).toBeInTheDocument();
  });

  it("titre refusé par le serveur : erreur sous le champ", async () => {
    openList([routes({ "POST /inventories": () => apiError(400, "VALIDATION_ERROR", "Données invalides", [{ field: "body.title", message: "Titre trop court côté serveur" }]) })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle campagne" }));
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    await userEvent.type(within(dialog).getByLabelText(/^Titre/), "Inventaire valide");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer la campagne" }));
    expect(await within(dialog).findByText("Titre trop court côté serveur", {}, SLOW)).toBeInTheDocument();
  });

  it("un auditeur (lecture et pointage) peut créer une campagne", async () => {
    openList([], "AUDITEUR");
    await ready();
    expect(screen.getByRole("button", { name: "Nouvelle campagne" })).toBeInTheDocument();
  });

  it("erreur 500 : état d'erreur avec « Réessayer »", async () => {
    let fail = true;
    renderApi(<InventoriesPage />, {
      path: "/inventaires",
      routePath: "/inventaires",
      handlers: [routes({ "GET /inventories": () => (fail ? apiError(500, "INTERNAL_ERROR", "x") : okJson(inventories, pageMeta(1, 20, 1))) })],
    });
    expect(await screen.findByText("Les campagnes n'ont pas pu être chargées", {}, SLOW)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    await ready();
  });
});

describe("détail d'une campagne contre l'API", () => {
  const todoItem = detail.items.find((i) => !i.found && !i.checkedAt) ?? detail.items.find((i) => !i.found)!;
  const itemPath = (item = todoItem) => `PATCH /inventories/${detail.id}/items/${item.id}`;

  function openDetail(handlers: Handler[] = [], role?: Role) {
    return renderApi(<InventoryDetailPage />, {
      path: `/inventaires/${detail.id}`,
      routePath: "/inventaires/:id",
      role,
      handlers: [
        ...handlers,
        routes({
          [`GET /inventories/${detail.id}`]: () => okJson(detail),
          "GET /equipments": () => okJson(equipments, pageMeta(1, 50, equipments.length)),
        }),
      ],
    });
  }
  const ready = () => screen.findByRole("heading", { level: 1, name: detail.title }, SLOW);
  const rowOf = async (item = todoItem) => (await screen.findAllByRole("button", { name: `Marquer ${item.equipmentName} comme trouvé` }, SLOW))[0];

  it("affiche la campagne réelle : équipements, pointage et avancement", async () => {
    openDetail();
    await ready();
    expect(await screen.findByText(`${detail.totals.found} sur ${detail.totals.total} équipements retrouvés`, {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Équipements de la campagne" }, SLOW)).toBeInTheDocument();
  });

  it("résultats détaillés : une ligne trouvée ailleurs porte la localisation constatée et l'attendue, et a son onglet", async () => {
    const moved = detail.items.find((i) => i.found)!;
    const withMoved: InventoryDetail = {
      ...detail,
      departmentName: "Finance",
      totals: { ...detail.totals, verified: detail.totals.verified - 1, otherLocation: 1 },
      items: detail.items.map((i) => (i.id === moved.id ? { ...i, result: "OTHER_LOCATION" as const, foundLocation: "Salle B", expectedLocation: "Bureau 1" } : i)),
    };
    openDetail([routes({ [`GET /inventories/${detail.id}`]: () => okJson(withMoved) })]);
    await ready();
    expect(await screen.findByText("· service : Finance")).toBeInTheDocument();
    expect(await screen.findByRole("tab", { name: "Autre localisation (1)" }, SLOW)).toBeInTheDocument();
    expect(await screen.findByText("Trouvé : Salle B")).toBeInTheDocument();
    expect(screen.getByText("Enregistré : Bureau 1")).toBeInTheDocument();
    expect(screen.getAllByText(moved.inventoryNumber!).length).toBeGreaterThan(0);
  });

  it("« Trouvé » : PATCH {found:true} sur la ligne, sans toucher à la note, puis relecture de la campagne", async () => {
    const patch = vi.fn(() => okJson({ ...todoItem, found: true }));
    const { requests } = openDetail([routes({ [itemPath()]: patch })]);
    await ready();
    const before = requestsTo(requests, "GET", `/inventories/${detail.id}`).length;
    await userEvent.click(await rowOf());
    await waitFor(() => expect(requestsTo(requests, "PATCH", `/inventories/${detail.id}/items/${todoItem.id}`)).toHaveLength(1), SLOW);
    expect(requestsTo(requests, "PATCH", `/inventories/${detail.id}/items/${todoItem.id}`)[0].body).toEqual({ found: true });
    await waitFor(() => expect(requestsTo(requests, "GET", `/inventories/${detail.id}`).length).toBeGreaterThan(before), SLOW);
  });

  it("« Introuvable » : la note saisie est envoyée avec found:false", async () => {
    const { requests } = openDetail([routes({ [itemPath()]: () => okJson({ ...todoItem, found: false }) })]);
    await ready();
    const triggers = await screen.findAllByRole("button", { name: `Marquer ${todoItem.equipmentName} comme introuvable` }, SLOW);
    await userEvent.click(triggers[0]);
    const dialog = await screen.findByRole("dialog", { name: "Équipement introuvable" }, SLOW);
    await userEvent.type(within(dialog).getByLabelText("Note"), "Dernier lieu connu : salle 12");
    await userEvent.click(within(dialog).getByRole("button", { name: "Marquer introuvable" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Équipement introuvable" })).not.toBeInTheDocument(), SLOW);
    expect(requestsTo(requests, "PATCH", `/inventories/${detail.id}/items/${todoItem.id}`)[0].body).toEqual({ found: false, note: "Dernier lieu connu : salle 12" });
  });

  it("campagne clôturée entre-temps : le pointage est refusé avec une explication", async () => {
    openDetail([routes({ [itemPath()]: () => apiError(409, "INVENTORY_CLOSED", "Cette campagne d'inventaire est clôturée") })]);
    await ready();
    await userEvent.click(await rowOf());
    expect(await screen.findByText("La campagne est clôturée", {}, SLOW)).toBeInTheDocument();
  });

  it("clôture : POST /inventories/:id/close après confirmation, message sans « simulation »", async () => {
    const post = vi.fn(() => okJson({ ...detail, status: "COMPLETED", endedAt: new Date().toISOString() }));
    const { requests } = openDetail([routes({ [`POST /inventories/${detail.id}/close`]: post })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Clôturer la campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Clôturer la campagne ?" }, SLOW);
    expect(dialog).toHaveTextContent("pas encore été contrôlé");
    await userEvent.click(within(dialog).getByRole("button", { name: "Clôturer" }));
    expect(await screen.findByText("Campagne clôturée", { selector: "*" }, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/inventories/${detail.id}/close`)).toHaveLength(1);
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("double clic sur « Clôturer » : une seule clôture", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = openDetail([routes({ [`POST /inventories/${detail.id}/close`]: async () => (await gate, okJson(detail)) })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Clôturer la campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Clôturer la campagne ?" }, SLOW);
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Clôturer" }));
    release();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Clôturer la campagne ?" })).not.toBeInTheDocument(), SLOW);
    expect(requestsTo(requests, "POST", `/inventories/${detail.id}/close`)).toHaveLength(1);
  });

  it("déjà clôturée par quelqu'un d'autre (409) : la page passe en lecture seule avec une information", async () => {
    openDetail([routes({ [`POST /inventories/${detail.id}/close`]: () => apiError(409, "INVENTORY_CLOSED", "clôturée") })]);
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Clôturer la campagne" }));
    const dialog = await screen.findByRole("dialog", { name: "Clôturer la campagne ?" }, SLOW);
    await userEvent.click(within(dialog).getByRole("button", { name: "Clôturer" }));
    expect(await screen.findByText("Cette campagne était déjà clôturée", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Campagne clôturée", { selector: "[role='status'] *, div *" })).toBeInTheDocument();
  });

  it("introuvable ou lien mal formé : « Campagne introuvable »", async () => {
    renderApi(<InventoryDetailPage />, {
      path: "/inventaires/abc",
      routePath: "/inventaires/:id",
      handlers: [routes({ "GET /inventories/abc": () => apiError(400, "VALIDATION_ERROR", "Données invalides") })],
    });
    expect(await screen.findByText("Campagne introuvable", {}, SLOW)).toBeInTheDocument();
  });

  it("un auditeur peut pointer et ajouter des équipements, mais pas clôturer", async () => {
    openDetail([], "AUDITEUR");
    await ready();
    expect(screen.getByRole("button", { name: "Ajouter des équipements" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clôturer la campagne" })).not.toBeInTheDocument();
  });
});

describe("ajouter des équipements à une campagne", () => {
  const emptyCampaign: InventoryDetail = { ...detail, items: [], totals: { total: 0, found: 0, missing: 0, verified: 0, otherLocation: 0, notFound: 0, unverified: 0 } };

  function openEmpty(handlers: Handler[] = []) {
    return renderApi(<InventoryDetailPage />, {
      path: `/inventaires/${detail.id}`,
      routePath: "/inventaires/:id",
      handlers: [
        ...handlers,
        routes({
          [`GET /inventories/${detail.id}`]: () => okJson(emptyCampaign),
          "GET /equipments": () => okJson(equipments, pageMeta(1, 50, equipments.length)),
        }),
      ],
    });
  }
  const openDialog = async () => {
    await screen.findByRole("heading", { level: 1, name: detail.title }, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Ajouter des équipements" }));
    const dialog = await screen.findByRole("dialog", { name: "Ajouter des équipements" }, SLOW);
    await within(dialog).findByRole("list", { name: "Équipements disponibles pour la campagne" }, SLOW);
    return dialog;
  };

  it("une campagne vide invite à ajouter des équipements", async () => {
    openEmpty();
    expect(await screen.findByText("Aucun équipement dans cette campagne", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Ajoutez les équipements à contrôler pour démarrer le pointage.")).toBeInTheDocument();
  });

  it("liste les équipements de l'API triés par nom, 50 au plus, et envoie la sélection à POST /inventories/:id/items", async () => {
    const post = vi.fn(() => created({ added: 2 }));
    const { requests } = openEmpty([routes({ [`POST /inventories/${detail.id}/items`]: post })]);
    const dialog = await openDialog();
    expect(Object.fromEntries(lastQuery(requests, "/equipments")!)).toMatchObject({ sortBy: "name", sortOrder: "asc", limit: "50" });
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[0].serialNumber) }));
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[1].serialNumber) }));
    expect(within(dialog).getByText("2 équipements sélectionnés")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Ajouter 2 équipements" }));
    expect(await screen.findByText("2 équipements ajoutés à la campagne", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", `/inventories/${detail.id}/items`)[0].body).toEqual({ equipmentIds: [equipments[0].id, equipments[1].id] });
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
  });

  it("le bouton d'ajout reste inactif tant que rien n'est coché", async () => {
    openEmpty();
    const dialog = await openDialog();
    expect(within(dialog).getByRole("button", { name: "Ajouter" })).toBeDisabled();
  });

  it("la recherche interroge l'API (nom ou numéro de série) après une courte pause, la sélection est conservée", async () => {
    const { requests } = openEmpty();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[0].serialNumber) }));
    await userEvent.type(within(dialog).getByLabelText("Rechercher"), "cisco");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("search")).toBe("cisco"), SLOW);
    expect(within(dialog).getByText("1 équipement sélectionné")).toBeInTheDocument();
  });

  it("les équipements déjà dans la campagne ne sont pas sélectionnables", async () => {
    renderApi(<InventoryDetailPage />, {
      path: `/inventaires/${detail.id}`,
      routePath: "/inventaires/:id",
      handlers: [
        routes({
          [`GET /inventories/${detail.id}`]: () => okJson({ ...detail, items: [{ ...detail.items[0], equipmentId: equipments[0].id }] }),
          "GET /equipments": () => okJson(equipments, pageMeta(1, 50, equipments.length)),
        }),
      ],
    });
    const dialog = await openDialog();
    const checkbox = within(dialog).getByRole("checkbox", { name: new RegExp(`${equipments[0].serialNumber}.*déjà dans la campagne`) });
    expect(checkbox).toBeDisabled();
    expect(checkbox).toBeChecked();
  });

  it("équipement déjà présent côté serveur (409) : explication, sélection conservée", async () => {
    openEmpty([routes({ [`POST /inventories/${detail.id}/items`]: () => apiError(409, "INVENTORY_ITEM_ALREADY_EXISTS", "déjà présent") })]);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[0].serialNumber) }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Ajouter 1 équipement" }));
    expect(await within(dialog).findByText("Certains équipements sont déjà dans la campagne", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByText("1 équipement sélectionné")).toBeInTheDocument();
  });

  it("serveur injoignable : message dédié, sélection conservée", async () => {
    openEmpty([
      (request) => {
        if (request.method === "POST") throw new TypeError("Failed to fetch");
        return undefined;
      },
    ]);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[0].serialNumber) }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Ajouter 1 équipement" }));
    expect(await within(dialog).findByText("Serveur injoignable", {}, SLOW)).toBeInTheDocument();
  });

  it("double clic : un seul envoi", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = openEmpty([routes({ [`POST /inventories/${detail.id}/items`]: async () => (await gate, created({ added: 1 })) })]);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: new RegExp(equipments[0].serialNumber) }));
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Ajouter 1 équipement" }));
    release();
    await screen.findByText("1 équipement ajouté à la campagne", {}, SLOW);
    expect(requestsTo(requests, "POST", `/inventories/${detail.id}/items`)).toHaveLength(1);
  });
});
