import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Equipment } from "../../data/types";
import categoriesFixture from "../../test/fixtures/api/categories.json";
import equipmentsFixture from "../../test/fixtures/api/equipments-page.json";
import { apiError, lastQuery, okJson, pageMeta, renderApi, requestsTo, routes, type Handler } from "../../test/apiHarness";
import EquipmentsPage from "./EquipmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

// Réponses RÉELLES de l'API (jeu de démonstration), typées : un écart de forme avec le type du frontend casse la compilation.
const equipments = equipmentsFixture.data as Equipment[];
const categories = categoriesFixture.data as Category[];

const list = (items: Equipment[] = equipments, total = 41, page = 1, limit = 20) => okJson(items, pageMeta(page, limit, total));
function backend(extra: Handler[] = []) {
  return [
    ...extra,
    routes({
      "GET /equipments": () => list(),
      "GET /categories": () => okJson(categories, pageMeta(1, 100, categories.length)),
    }),
  ];
}

async function open(options: { path?: string; handlers?: Handler[]; role?: Parameters<typeof renderApi>[1] extends infer O ? (O extends { role?: infer R } ? R : never) : never } = {}) {
  const utils = renderApi(<EquipmentsPage />, {
    path: options.path ?? "/equipements",
    routePath: "/equipements",
    handlers: backend(options.handlers),
    role: options.role,
    extraRoutes: <Route path="/equipements/:id" element={<p>fiche</p>} />,
  });
  await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
  return utils;
}

describe("liste des équipements contre l'API", () => {
  it("affiche les équipements renvoyés par l'API (jamais les jeux fictifs) avec leur total", async () => {
    await open();
    const table = screen.getByRole("table", { name: "Liste des équipements" });
    for (const e of equipments) expect(within(table).getAllByText(e.serialNumber).length).toBeGreaterThan(0);
    expect(screen.getByText("41 équipements")).toBeInTheDocument();
    expect(screen.queryByText("Portable Dell Latitude 5440")).not.toBeInTheDocument();
  });

  it("la colonne « N° inventaire » montre les numéros attribués par le serveur, et la recherche par numéro est transmise telle quelle", async () => {
    const { requests } = await open();
    const table = screen.getByRole("table", { name: "Liste des équipements" });
    for (const e of equipments) expect(within(table).getAllByText(e.inventoryNumber).length).toBeGreaterThan(0);
    await userEvent.type(screen.getByLabelText("Rechercher"), "INV-0042");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("search")).toBe("INV-0042"), SLOW);
  });

  it("première requête : tri par date d'ajout décroissante, page 1, 20 par page, aucun paramètre vide", async () => {
    const { requests } = await open();
    const q = lastQuery(requests, "/equipments")!;
    expect(Object.fromEntries(q)).toEqual({ sortBy: "createdAt", sortOrder: "desc", page: "1", limit: "20" });
  });

  it("la recherche part après la pause de frappe, sous le nom `search`", async () => {
    const { requests } = await open();
    await userEvent.type(screen.getByLabelText("Rechercher"), "cisco");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("search")).toBe("cisco"), SLOW);
    expect(lastQuery(requests, "/equipments")?.get("page")).toBe("1");
  });

  it("statut, catégorie et tri sont envoyés avec les noms de l'API", async () => {
    const { requests } = await open();
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "ASSIGNED");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("status")).toBe("ASSIGNED"), SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Catégorie"), categories[0].id);
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("categoryId")).toBe(categories[0].id), SLOW);
    await userEvent.selectOptions(screen.getByLabelText("Trier par"), "serie");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("sortBy")).toBe("serialNumber"), SLOW);
    expect(lastQuery(requests, "/equipments")?.get("sortOrder")).toBe("asc");
  });

  it("« Plus anciens » envoie sortBy=createdAt&sortOrder=asc", async () => {
    const { requests } = await open();
    await userEvent.selectOptions(screen.getByLabelText("Trier par"), "anciens");
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("sortOrder")).toBe("asc"), SLOW);
    expect(lastQuery(requests, "/equipments")?.get("sortBy")).toBe("createdAt");
  });

  it("la période « Ajouté du / au » est envoyée à l'API (createdFrom / createdTo), plus de filtrage côté écran", async () => {
    const { requests } = await open();
    fireEvent.change(screen.getByLabelText("Ajouté du"), { target: { value: "2026-03-01" } });
    fireEvent.change(screen.getByLabelText("Ajouté au"), { target: { value: "2026-03-31" } });
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("createdTo")).toBe("2026-03-31"), SLOW);
    expect(lastQuery(requests, "/equipments")?.get("createdFrom")).toBe("2026-03-01");
  });

  it("une période incohérente n'est jamais envoyée à l'API", async () => {
    const { requests } = await open();
    const before = requestsTo(requests, "GET", "/equipments").length;
    fireEvent.change(screen.getByLabelText("Ajouté du"), { target: { value: "2026-03-20" } });
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("createdFrom")).toBe("2026-03-20"), SLOW);
    const mid = requestsTo(requests, "GET", "/equipments").length;
    fireEvent.change(screen.getByLabelText("Ajouté au"), { target: { value: "2026-03-10" } });
    expect(await screen.findByText("La date de fin doit être le même jour ou après la date de début.")).toBeInTheDocument();
    expect(requestsTo(requests, "GET", "/equipments")).toHaveLength(mid);
    expect(mid).toBeGreaterThan(before);
  });

  it("un lien déjà filtré (?tri=anciens&du=…) envoie les bons paramètres dès la première requête", async () => {
    const { requests } = await open({ path: "/equipements?tri=anciens&du=2026-01-01&au=2026-06-30&statut=AVAILABLE" });
    const q = lastQuery(requests, "/equipments")!;
    expect(Object.fromEntries(q)).toMatchObject({ sortOrder: "asc", createdFrom: "2026-01-01", createdTo: "2026-06-30", status: "AVAILABLE" });
  });

  it("la pagination demande la page suivante à l'API", async () => {
    const { requests } = await open();
    await userEvent.click(screen.getByRole("button", { name: /Page suivante|Suivant/ }));
    await waitFor(() => expect(lastQuery(requests, "/equipments")?.get("page")).toBe("2"), SLOW);
  });

  it("les catégories du filtre viennent de l'API", async () => {
    await open();
    const select = screen.getByLabelText("Catégorie");
    for (const c of categories) expect(within(select).getByRole("option", { name: c.name })).toBeInTheDocument();
  });

  it("aucun résultat : message « Aucun résultat », et « Effacer les filtres » relance la requête sans filtre", async () => {
    const { requests } = renderApi(<EquipmentsPage />, {
      path: "/equipements?q=introuvable",
      routePath: "/equipements",
      handlers: [
        routes({
          "GET /equipments": (r) => (r.query.get("search") ? okJson([], pageMeta(1, 20, 0)) : list()),
          "GET /categories": () => okJson(categories, pageMeta(1, 100, categories.length)),
        }),
      ],
    });
    expect(await screen.findByText("Aucun résultat", {}, SLOW)).toBeInTheDocument();
    expect(lastQuery(requests, "/equipments")?.get("search")).toBe("introuvable");
    await userEvent.click(screen.getAllByRole("button", { name: "Effacer les filtres" })[0]);
    await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
    expect(lastQuery(requests, "/equipments")?.has("search")).toBe(false);
  });

  it("erreur 500 : état d'erreur avec « Réessayer », qui relance et affiche la liste", async () => {
    let fail = true;
    renderApi(<EquipmentsPage />, {
      path: "/equipements",
      routePath: "/equipements",
      handlers: [
        routes({
          "GET /equipments": () => (fail ? apiError(500, "INTERNAL_ERROR", "ECONNREFUSED 127.0.0.1:5432") : list()),
          "GET /categories": () => okJson(categories, pageMeta(1, 100, categories.length)),
        }),
      ],
    });
    expect(await screen.findByText("La liste des équipements n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("ECONNREFUSED");
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
  });

  it("serveur injoignable : état d'erreur, navigation toujours possible", async () => {
    renderApi(<EquipmentsPage />, {
      path: "/equipements",
      routePath: "/equipements",
      handlers: [
        () => {
          throw new TypeError("Failed to fetch");
        },
      ],
    });
    expect(await screen.findByText("La liste des équipements n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
  });

  it("les aperçus ?etat=erreur sont ignorés : on montre ce que renvoie l'API", async () => {
    await open({ path: "/equipements?etat=erreur" });
    expect(screen.getByRole("table", { name: "Liste des équipements" })).toBeInTheDocument();
  });
});

describe("liste des équipements : droits", () => {
  it("un employé voit la liste mais ni Modifier, ni Supprimer, ni Ajouter", async () => {
    await open({ role: "EMPLOYE" });
    expect(screen.queryAllByRole("link", { name: /^Modifier / })).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: /^Supprimer / })).toHaveLength(0);
    expect(screen.queryByRole("link", { name: /Ajouter un équipement/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Voir le détail de / }).length).toBeGreaterThan(0);
  });
});

describe("liste des équipements : suppression réelle", () => {
  const target = equipments.find((e) => e.status !== "ASSIGNED")!;
  const assignedRow = equipments.find((e) => e.status === "ASSIGNED");
  const deleteButton = (name: string) => screen.findAllByRole("button", { name: `Supprimer ${name}` }, SLOW).then((all) => all[0]);

  it("supprime un équipement sans historique : DELETE, message sans « simulation », puis la liste est relue", async () => {
    const del = vi.fn(() => okJson({ deleted: true }));
    const { requests } = await open({
      handlers: [routes({ "GET /assignments": () => okJson([], pageMeta(1, 100, 0)), [`DELETE /equipments/${target.id}`]: del })],
    });
    const before = requestsTo(requests, "GET", "/equipments").length;
    await userEvent.click(await deleteButton(target.name));
    const dialog = await screen.findByRole("dialog", { name: `Supprimer « ${target.name} » (${target.serialNumber}) ?` }, SLOW);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Supprimer l'équipement" })).toBeEnabled(), SLOW);
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await screen.findByText(`« ${target.name} » supprimé`, {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(del).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(requestsTo(requests, "GET", "/equipments").length).toBeGreaterThan(before), SLOW);
  });

  it("l'historique de CET équipement est lu avant de proposer l'action", async () => {
    const { requests } = await open({ handlers: [routes({ "GET /assignments": () => okJson([], pageMeta(1, 100, 0)) })] });
    await userEvent.click(await deleteButton(target.name));
    await screen.findByRole("dialog", {}, SLOW);
    await waitFor(() => expect(requestsTo(requests, "GET", "/assignments").length).toBeGreaterThan(0), SLOW);
    expect(requestsTo(requests, "GET", "/assignments")[0].query.get("equipmentId")).toBe(target.id);
  });

  it("équipement affecté : « Suppression impossible » sans aucune requête de suppression", async () => {
    if (!assignedRow) return;
    const { requests } = await open({ handlers: [routes({ "GET /assignments": () => okJson([], pageMeta(1, 100, 0)) })] });
    await userEvent.click(await deleteButton(assignedRow.name));
    expect(await screen.findByRole("dialog", { name: "Suppression impossible" }, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "DELETE", `/equipments/${assignedRow.id}`)).toHaveLength(0);
  });
});

describe("liste des équipements : export réel", () => {
  const csv = (headers: Record<string, string> = {}) => new Response("Nom;Numéro de série\nPortable;SN-1\n", { status: 200, headers: { "Content-Type": "text/csv", ...headers } });

  function stubDownload() {
    const created: Blob[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: (b: Blob) => (created.push(b), "blob:test") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
    return { created, click };
  }

  it("télécharge le fichier du serveur avec les filtres affichés, sans « simulation »", async () => {
    const { created, click } = stubDownload();
    const { requests } = await open({
      path: "/equipements?q=cisco&statut=AVAILABLE&du=2026-01-01&au=2026-06-30",
      handlers: [routes({ "GET /equipments/export": () => csv({ "X-Total-Count": "9", "Content-Disposition": 'attachment; filename="equipements.csv"' }) })],
    });
    await userEvent.click(screen.getByRole("button", { name: "Exporter" }));
    expect(await screen.findByText("Export téléchargé : 9 équipements (filtres appliqués)", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    const q = requestsTo(requests, "GET", "/equipments/export")[0].query;
    expect(Object.fromEntries(q)).toEqual({ format: "csv", search: "cisco", status: "AVAILABLE", createdFrom: "2026-01-01", createdTo: "2026-06-30" });
    expect(created).toHaveLength(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("refus du serveur (403) : message clair, rien n'est enregistré", async () => {
    const { created, click } = stubDownload();
    await open({ handlers: [routes({ "GET /equipments/export": () => apiError(403, "FORBIDDEN", "Accès refusé") })] });
    await userEvent.click(screen.getByRole("button", { name: "Exporter" }));
    expect(await screen.findByText("L'export n'a pas pu être téléchargé", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("Votre rôle ne permet pas l'export.")).toBeInTheDocument();
    expect(created).toHaveLength(0);
    click.mockRestore();
  });

  it("double clic sur « Exporter » : un seul téléchargement", async () => {
    const { click } = stubDownload();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = await open({ handlers: [routes({ "GET /equipments/export": async () => (await gate, csv()) })] });
    await userEvent.dblClick(screen.getByRole("button", { name: "Exporter" }));
    release();
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1), SLOW);
    expect(requestsTo(requests, "GET", "/equipments/export")).toHaveLength(1);
    click.mockRestore();
  });
});
