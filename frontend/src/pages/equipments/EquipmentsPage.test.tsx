import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider, listEquipments } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import EquipmentsPage from "./EquipmentsPage";

// Ces tests mêlent délais réels (pause de la recherche, rechargement simulé) et rendu d'une liste de 20 lignes : sous charge
// (suite complète, CI), la marge par défaut de 5 s / 1 s est trop juste. On l'élargit au lieu de relancer jusqu'au succès.
vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

/** Affiche l'adresse courante et l'état de navigation : permet de vérifier où mène chaque action. */
function Where() {
  const location = useLocation();
  const ids = (location.state as { equipmentIds?: string[] } | null)?.equipmentIds;
  return (
    <div>
      <p data-testid="url">{location.pathname + location.search}</p>
      {ids && <p data-testid="state-ids">{ids.length}</p>}
    </div>
  );
}

function renderAt(path = "/equipements", delayMs = 0) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={delayMs}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/equipements" element={<EquipmentsPage />} />
              <Route path="/equipements/nouveau" element={<Where />} />
              <Route path="/equipements/:id" element={<Where />} />
              <Route path="/affectations" element={<Where />} />
            </Routes>
            <UrlProbe />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}
/** Sonde d'adresse toujours présente (même quand la page change). */
function UrlProbe() {
  const location = useLocation();
  return <span data-testid="current-url" hidden>{location.pathname + location.search}</span>;
}
const url = () => screen.getByTestId("current-url").textContent;
const ready = async (path?: string) => {
  renderAt(path);
  await screen.findByRole("table", { name: "Liste des équipements" });
};
const table = () => screen.getByRole("table", { name: "Liste des équipements" });
const dataRows = () => within(table()).getAllByRole("row").slice(1);
const defaultPage = listEquipments(mockDb, { limit: 20 });

describe("Équipements — liste", () => {
  it("annonce le titre, le nombre d'équipements et les 20 premiers, du plus récent au plus ancien", async () => {
    await ready();
    expect(screen.getByRole("heading", { level: 1, name: "Équipements" })).toBeInTheDocument();
    expect(screen.getByText("128 équipements")).toBeInTheDocument();
    const rows = dataRows();
    expect(rows).toHaveLength(20);
    expect(rows[0]).toHaveTextContent(defaultPage.items[0].serialNumber);
  });

  it("colonnes : équipement avec marque et modèle, série en police mono, catégorie, statut en français", async () => {
    await ready();
    const headers = within(table()).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Sélection", "Équipement", "N° inventaire", "Série", "Catégorie", "Statut", "Emplacement", "Actions"]);
    const first = defaultPage.items[0];
    const row = dataRows()[0];
    expect(within(row).getByText(first.serialNumber).closest("td")).toHaveClass("font-mono");
    expect(row).toHaveTextContent(first.category.name);
    expect(within(row).getByText(/Disponible|Affecté|En maintenance|À compléter|Retiré/)).toBeInTheDocument();
    expect(row.textContent).not.toMatch(/AVAILABLE|ASSIGNED|IN_MAINTENANCE|A_COMPLETER|RETIRED/);
  });

  it("la vignette est décorative (alt vide) : le nom de l'équipement n'est jamais lu deux fois", async () => {
    await ready();
    expect(table().querySelectorAll("img")).toHaveLength(0); // aucune photo dans les données : icône neutre masquée
    expect(table().querySelectorAll("svg[aria-hidden='true']").length).toBeGreaterThan(0);
  });

  it("ouvrir un équipement : le nom mène à sa fiche (bouton accessible, Entrée ou clic)", async () => {
    await ready();
    const first = defaultPage.items[0];
    await userEvent.click(within(dataRows()[0]).getByRole("button", { name: (n) => n.startsWith(first.name.slice(0, 20)) }));
    expect(url()).toBe(`/equipements/${first.id}`);
  });

  it("« Ajouter un équipement » mène au formulaire de création", async () => {
    await ready();
    expect(screen.getByRole("link", { name: "Ajouter un équipement" })).toHaveAttribute("href", "/equipements/nouveau");
  });

  it("exporter : une confirmation qui dit combien d'équipements et si les filtres s'appliquent", async () => {
    await ready("/equipements?statut=IN_MAINTENANCE");
    await userEvent.click(screen.getByRole("button", { name: "Exporter" }));
    const n = mockDb.equipments.filter((e) => e.status === "IN_MAINTENANCE").length;
    expect(await screen.findByText(new RegExp(`Export CSV lancé : ${n} équipements \\(filtres appliqués\\)`))).toBeInTheDocument();
  });
});

describe("Équipements — recherche, filtres et tri portés par l'adresse", () => {
  it("la zone de filtres est un formulaire de recherche nommé", async () => {
    await ready();
    expect(screen.getByRole("search", { name: "Filtrer les équipements" })).toBeInTheDocument();
  });

  it("filtrer par statut met à jour l'adresse, le décompte (« N résultats ») et la liste, et ramène à la première page", async () => {
    await ready("/equipements?page=3");
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "IN_MAINTENANCE");
    const n = mockDb.equipments.filter((e) => e.status === "IN_MAINTENANCE").length;
    await waitFor(() => expect(screen.getByText(`${n} résultats`)).toBeInTheDocument(), SLOW);
    expect(url()).toBe("/equipements?statut=IN_MAINTENANCE");
    for (const row of dataRows()) expect(row).toHaveTextContent("En maintenance");
  });

  it("filtrer par catégorie", async () => {
    await ready();
    const category = mockDb.categories[1];
    await userEvent.selectOptions(screen.getByLabelText("Catégorie"), category.id);
    await waitFor(() => expect(url()).toContain(`categorie=${category.id}`));
    const n = mockDb.equipments.filter((e) => e.categoryId === category.id).length;
    await waitFor(() => expect(screen.getByText(`${n} résultats`)).toBeInTheDocument(), SLOW);
  });

  it("recherche : sans accents ni casse, après une courte pause (pas une requête par frappe)", async () => {
    await ready();
    await userEvent.type(screen.getByLabelText("Rechercher"), "ECRAN", { delay: null });
    expect(screen.getByLabelText("Rechercher")).toHaveValue("ECRAN"); // la saisie s'affiche tout de suite
    expect(url()).toBe("/equipements"); // l'adresse n'a pas encore bougé (pause de 250 ms)
    await waitFor(() => expect(url()).toBe("/equipements?q=ECRAN"), SLOW);
    const n = listEquipments(mockDb, { q: "ecran", limit: 1000 }).items.length;
    expect(n).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByText(n === 1 ? "1 résultat" : `${n} résultats`)).toBeInTheDocument(), SLOW);
  });

  it("tri : « Nom (A → Z) » classe la liste et se retrouve dans l'adresse", async () => {
    await ready();
    await userEvent.selectOptions(screen.getByLabelText("Trier par"), "nom");
    await waitFor(() => expect(url()).toBe("/equipements?tri=nom"));
    const expected = listEquipments(mockDb, { sortBy: "name", sortOrder: "asc", limit: 20 }).items[0];
    await waitFor(() => expect(dataRows()[0]).toHaveTextContent(expected.serialNumber));
  });

  it("une adresse partagée restitue la même liste ; une valeur inconnue est ignorée sans erreur", async () => {
    await ready("/equipements?statut=RETIRED&tri=inconnu&page=-4&categorie=");
    const n = mockDb.equipments.filter((e) => e.status === "RETIRED").length;
    await waitFor(() => expect(screen.getByText(`${n} résultats`)).toBeInTheDocument(), SLOW);
    expect(screen.getByLabelText("Statut")).toHaveValue("RETIRED");
    expect(screen.getByLabelText("Trier par")).toHaveValue("recents");
  });

  it("« Effacer les filtres » n'apparaît que si un filtre est actif, et remet la liste complète", async () => {
    await ready();
    expect(screen.queryByRole("button", { name: "Effacer les filtres" })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "RETIRED");
    await userEvent.click(await screen.findByRole("button", { name: "Effacer les filtres" }));
    await waitFor(() => expect(screen.getByText("128 équipements")).toBeInTheDocument());
    expect(url()).toBe("/equipements");
  });

  it("l'aperçu ?etat= est conservé quand on filtre", async () => {
    renderAt("/equipements?etat=chargement");
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "RETIRED");
    expect(url()).toBe("/equipements?etat=chargement&statut=RETIRED");
  });
});

describe("Équipements — pagination", () => {
  it("page suivante : plage affichée, numéro de page et adresse à jour", async () => {
    await ready();
    expect(screen.getByText("Affichage de 1 à 20 sur 128 équipements")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    await waitFor(() => expect(screen.getByText("Affichage de 21 à 40 sur 128 équipements")).toBeInTheDocument());
    expect(screen.getByText("Page 2 sur 7")).toBeInTheDocument();
    expect(url()).toBe("/equipements?page=2");
  });

  it("dernière page partielle : 8 équipements, plage correcte, « Suivant » désactivé", async () => {
    await ready("/equipements?page=7");
    await waitFor(() => expect(screen.getByText("Affichage de 121 à 128 sur 128 équipements")).toBeInTheDocument());
    expect(dataRows()).toHaveLength(8);
    expect(screen.getByRole("button", { name: /Suivant/ })).toBeDisabled();
  });
});

describe("Équipements — sélection", () => {
  const boxes = () => within(table()).getAllByRole("checkbox");

  it("chaque ligne a une case nommée par son équipement ; rien n'est coché au départ", async () => {
    await ready();
    expect(boxes()).toHaveLength(20);
    expect(boxes()[0]).toHaveAccessibleName(`Sélectionner ${defaultPage.items[0].name}`);
    expect(boxes().every((b) => !(b as HTMLInputElement).checked)).toBe(true);
    expect(screen.queryByText(/sélectionné/)).not.toBeInTheDocument();
  });

  it("cocher une ligne annonce « 1 sélectionné » et propose d'affecter ou de tout désélectionner", async () => {
    await ready();
    await userEvent.click(boxes()[0]);
    expect(await screen.findByText("1 sélectionné")).toBeInTheDocument();
    expect(dataRows()[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Tout désélectionner" })).toBeInTheDocument();
    // La case « tout sélectionner » passe à l'état partiel.
    const all = screen.getByLabelText("Tout sélectionner sur cette page") as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
  });

  it("« Tout sélectionner » coche les 20 lignes de la page, puis les décoche", async () => {
    await ready();
    const all = screen.getByLabelText("Tout sélectionner sur cette page");
    await userEvent.click(all);
    expect(await screen.findByText("20 sélectionnés")).toBeInTheDocument();
    expect(boxes().every((b) => (b as HTMLInputElement).checked)).toBe(true);
    await userEvent.click(all);
    expect(screen.queryByText(/sélectionnés?$/)).not.toBeInTheDocument();
  });

  it("une sélection qui contient des équipements non disponibles : l'affectation est désactivée et la raison est écrite", async () => {
    await ready();
    await userEvent.click(screen.getByLabelText("Tout sélectionner sur cette page"));
    const notAvailable = defaultPage.items.filter((e) => e.status !== "AVAILABLE").length;
    expect(notAvailable).toBeGreaterThan(0);
    expect(await screen.findByRole("button", { name: "Affecter la sélection" })).toBeDisabled();
    expect(screen.getByText(/Seuls les équipements disponibles peuvent être affectés/)).toBeInTheDocument();
  });

  it("une sélection d'équipements disponibles uniquement : « Affecter la sélection » mène aux affectations avec les identifiants", async () => {
    await ready("/equipements?statut=AVAILABLE");
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(1));
    await userEvent.click(boxes()[0]);
    await userEvent.click(boxes()[1]);
    const assign = await screen.findByRole("button", { name: "Affecter la sélection" });
    expect(assign).toBeEnabled();
    await userEvent.click(assign);
    expect(url()).toBe("/affectations");
    expect(screen.getByTestId("state-ids")).toHaveTextContent("2");
  });

  it("changer de page ou de filtre vide la sélection (elle ne concerne que la liste affichée)", async () => {
    await ready();
    await userEvent.click(boxes()[0]);
    expect(await screen.findByText("1 sélectionné")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    await waitFor(() => expect(screen.getByText("Page 2 sur 7")).toBeInTheDocument());
    expect(screen.queryByText("1 sélectionné")).not.toBeInTheDocument();
  });

  it("cocher une case n'ouvre pas la fiche de l'équipement", async () => {
    await ready();
    await userEvent.click(boxes()[2]);
    expect(url()).toBe("/equipements");
  });
});

describe("Équipements — vide, chargement, erreur, rechargement", () => {
  it("aucun équipement dans le parc (?etat=vide) : explique le premier usage et propose d'ajouter", async () => {
    renderAt("/equipements?etat=vide");
    expect(await screen.findByRole("heading", { name: "Aucun équipement dans le parc" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Ajouter un équipement" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aucun résultat pour une recherche : distingué du premier usage, avec « Effacer les filtres »", async () => {
    await ready();
    await userEvent.type(screen.getByLabelText("Rechercher"), "zzz-introuvable", { delay: null });
    // Ce test passe en ~1 s isolé mais arrive tard dans un long fichier (rendu de nombreuses listes de 20 lignes) : marge élargie.
    // On attend le texte (rapide) puis on vérifie le rôle une seule fois : interroger les rôles à chaque tentative coûte cher.
    expect(await screen.findByText("Aucun résultat", {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aucun résultat" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Aucun équipement dans le parc" })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Effacer les filtres" }).at(-1)!);
    await screen.findByRole("table", { name: "Liste des équipements" }, SLOW);
    expect(screen.getByLabelText("Rechercher")).toHaveValue("");
  });

  it("chargement (?etat=chargement) : squelette annoncé, filtres déjà utilisables, pas de tableau", async () => {
    renderAt("/equipements?etat=chargement");
    const label = await screen.findByText("Chargement des équipements");
    expect(label.closest("[role=status]")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Rechercher")).toBeEnabled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("erreur (?etat=erreur) : message annoncé et « Réessayer »", async () => {
    renderAt("/equipements?etat=erreur");
    expect(await screen.findByText("La liste des équipements n'a pas pu être chargée")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("pendant un rechargement, la liste précédente reste visible, atténuée et annoncée (pas de squelette à chaque filtre)", async () => {
    renderAt("/equipements", 1200);
    await screen.findByRole("table", { name: "Liste des équipements" }, { timeout: 6000 });
    await userEvent.selectOptions(screen.getByLabelText("Statut"), "RETIRED");
    // La table précédente est toujours là, marquée occupée.
    expect(screen.getByRole("table", { name: "Liste des équipements" })).toBeInTheDocument();
    expect(screen.getByRole("table").closest("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByText("Chargement des équipements")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("table").closest("[aria-busy='true']")).toBeNull(), { timeout: 6000 });
  });
});
