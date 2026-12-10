import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { auditActionLabel } from "../../data/labels";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import type { MockDb } from "../../data/types";
import { formatFcfa, formatNumber } from "../../lib/format";
import { ThemeProvider } from "../../theme/ThemeProvider";
import DashboardPage from "./DashboardPage";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderAt(path = "/", db?: MockDb) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0} db={db}>
          <MemoryRouter initialEntries={[path]}>
            <DashboardPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const ready = async (path?: string, db?: MockDb) => {
  renderAt(path, db);
  await screen.findByRole("group", { name: "Chiffres clés" });
};
const kpis = mockDb.dashboard;
/** La carte (conteneur arrondi) qui porte un titre donné. */
const cardOf = (title: string) => screen.getByRole("heading", { name: title }).closest("div.rounded-lg") as HTMLElement;

describe("Tableau de bord — vue d'ensemble", () => {
  it("la somme des groupes de situation égale le total, dans les données et à l'écran", async () => {
    const { situation } = kpis.overview;
    expect(Object.values(situation).reduce((a, b) => a + b, 0)).toBe(kpis.equipments.total);
    await ready();
    const card = cardOf("Équipements");
    const list = within(card).getByRole("list", { name: "Répartition par situation" });
    for (const [label, key] of [["En service", "inService"], ["En stock", "inStock"], ["En maintenance", "inMaintenance"], ["En panne", "broken"]] as const) {
      const row = within(list).getByText(label).closest("li")!;
      expect(within(row).getByText(formatNumber(situation[key]))).toBeInTheDocument();
    }
    expect(within(card).getByText(new RegExp(`^${formatNumber(kpis.equipments.total)}`))).toBeInTheDocument();
  });

  it("valeur du parc : montant en FCFA, précisé « sans amortissement », équipements sans prix signalés", async () => {
    await ready();
    const card = cardOf("Valeur du parc");
    // Les espaces de milliers et celle avant l'unité sont insécables : on compare le texte avec des espaces simples.
    const plain = (text: string) => text.split(String.fromCharCode(0x00a0)).join(" ").split(String.fromCharCode(0x202f)).join(" ");
    const amount = plain(formatFcfa(kpis.overview.parkValue.total));
    expect(within(card).getByText((_, el) => el?.tagName === "P" && plain(el.textContent ?? "") === amount)).toBeInTheDocument();
    expect(within(card).getByText("Valeur d'achat, sans amortissement.")).toBeInTheDocument();
    if (kpis.overview.parkValue.unpricedCount > 0) expect(within(card).getByText(/sans prix d'achat/)).toBeInTheDocument();
  });

  it("services : classement par nombre d'équipements, et aucun montant de maintenance affiché", async () => {
    await ready();
    const card = cardOf("Services qui utilisent le plus d'équipements");
    for (const d of kpis.overview.topDepartments) expect(within(card).getByRole("meter", { name: d.name })).toHaveAttribute("aria-valuenow", String(d.count));
    expect(document.body).not.toHaveTextContent(/Maintenance ce mois/i);
  });

  it("aucun service ne détient d'équipement : message explicite, pas de ligne vide", async () => {
    const db: MockDb = { ...mockDb, dashboard: { ...mockDb.dashboard, overview: { ...mockDb.dashboard.overview, topDepartments: [] } } };
    await ready("/", db);
    expect(within(cardOf("Services qui utilisent le plus d'équipements")).getByText("Aucun service n'utilise encore d'équipement.")).toBeInTheDocument();
  });
});

describe("Tableau de bord — état nominal", () => {
  it("annonce le titre de la page et la date des données", async () => {
    await ready();
    expect(screen.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeInTheDocument();
    expect(screen.getByText(/Données du \d{1,2} (novembre) 2026/)).toBeInTheDocument();
  });

  it("chiffres clés : équipements, affectations en cours et inventaires en cours, chacun menant à son écran", async () => {
    await ready();
    const figures = screen.getByRole("group", { name: "Chiffres clés" });
    const equipments = within(figures).getByRole("link", { name: /Équipements/ });
    expect(equipments).toHaveTextContent(formatNumber(kpis.equipments.total));
    expect(equipments).toHaveAttribute("href", "/equipements");
    const assignments = within(figures).getByRole("link", { name: /Affectations/ });
    expect(assignments).toHaveTextContent(formatNumber(kpis.assignments.active));
    expect(assignments).toHaveAttribute("href", "/affectations");
    const inventories = within(figures).getByRole("link", { name: /Inventaires/ });
    expect(inventories).toHaveTextContent(formatNumber(kpis.inventories.inProgress));
    expect(inventories).toHaveAttribute("href", "/inventaires");
  });

  it("les chiffres sont ceux des jeux de données (jamais un nombre figé dans l'écran)", () => {
    // Cohérence avec la base : le total affiché vient de l'agrégat calculé depuis les listes.
    expect(kpis.equipments.total).toBe(mockDb.equipments.length);
    expect(kpis.assignments.active).toBe(mockDb.assignments.filter((a) => a.status === "ACTIVE").length);
  });

  it("répartition par statut : libellés français issus de l'API, sans code brut, avec valeurs", async () => {
    await ready();
    const card = cardOf("Répartition par statut");
    for (const label of ["Disponible", "Affecté", "En maintenance", "À compléter", "Retiré"]) {
      expect(within(card).getByText(label)).toBeInTheDocument();
    }
    expect(card.textContent).not.toMatch(/AVAILABLE|ASSIGNED|IN_MAINTENANCE|A_COMPLETER|RETIRED/);
    expect(within(card).getByRole("img", { name: /Répartition/ })).toBeInTheDocument();
  });

  it("catégories : les plus fournies d'abord, limitées à 6, avec la disponibilité en clair", async () => {
    await ready();
    const card = cardOf("Équipements par catégorie");
    const meters = within(card).getAllByRole("meter");
    expect(meters).toHaveLength(Math.min(6, kpis.equipments.byCategory.length));
    const totals = meters.map((m) => Number(m.getAttribute("aria-valuenow")));
    expect([...totals].sort((a, b) => b - a)).toEqual(totals);
    expect(within(card).getAllByText(/disponible/).length).toBeGreaterThan(0);
    // Sous-titre quand toutes les catégories ne tiennent pas.
    if (kpis.equipments.byCategory.length > 6) expect(within(card).getByText(/plus fournies sur/)).toBeInTheDocument();
  });

  it("un nom de catégorie très long n'est pas coupé", async () => {
    await ready();
    const long = kpis.equipments.byCategory.find((c) => c.name.length > 60)!;
    const label = screen.getByText(long.name);
    expect(label.className).not.toMatch(/truncate/);
    expect(label).toHaveClass("break-words");
  });

  it("affectations en cours par type, avec les libellés de l'API", async () => {
    await ready();
    const card = cardOf("Affectations en cours");
    for (const label of ["Utilisateurs", "Départements", "Postes"]) expect(within(card).getByText(label)).toBeInTheDocument();
    const values = within(card).getAllByRole("meter").map((m) => Number(m.getAttribute("aria-valuenow")));
    expect(values.reduce((s, v) => s + v, 0)).toBe(kpis.assignments.active);
  });

  it("activité récente : 8 actions, la plus récente d'abord, en français, avec acteur et date relative", async () => {
    await ready();
    const card = cardOf("Activité récente");
    // L'activité se charge à part : on attend la liste réelle (son lien de bas de carte), pas les lignes du squelette.
    await within(card).findByRole("link", { name: "Voir tout le journal" });
    const items = within(card).getAllByRole("listitem");
    expect(items).toHaveLength(8);
    expect(items[0]).toHaveTextContent(auditActionLabel(mockDb.auditLogs[0].action));
    expect(card.textContent).not.toMatch(/[A-Z]{4,}_[A-Z]{3,}/); // aucun code d'action brut
    const times = within(card).getAllByText((_, el) => el?.tagName === "TIME");
    expect(times).toHaveLength(8);
    for (const t of times) expect(t).toHaveAttribute("datetime");
    expect(within(card).getByRole("link", { name: "Voir tout le journal" })).toHaveAttribute("href", "/audit");
  });

  it("une action sans acteur identifié est lisible (« Non authentifié » / « Compte introuvable »)", async () => {
    const withAnon: MockDb = {
      ...mockDb,
      auditLogs: [{ ...mockDb.auditLogs[0], action: "LOGIN_FAILED", actorId: null, actorName: null }, ...mockDb.auditLogs.slice(1)],
    };
    await ready("/", withAnon);
    expect(await screen.findByText(/Non authentifié/)).toBeInTheDocument();
    expect(screen.getByText("Tentative de connexion échouée")).toBeInTheDocument();
  });

  it("les actions de la page : exporter (simulé) et ajouter un équipement", async () => {
    await ready();
    expect(screen.getByRole("link", { name: "Ajouter un équipement" })).toHaveAttribute("href", "/equipements/nouveau");
    await userEvent.click(screen.getByRole("button", { name: "Exporter le parc" }));
    expect(await screen.findByText("Export du parc lancé (simulation)")).toBeInTheDocument();
  });

  it("chiffres clés compacts : trois colonnes dès le mobile (pas de pile qui repousse les graphiques)", async () => {
    await ready();
    const figures = screen.getByRole("group", { name: "Chiffres clés" });
    expect(figures.firstElementChild).toHaveClass("grid", "grid-cols-3");
    expect(figures.firstElementChild!.className).not.toMatch(/flex-col/);
  });

  it("le lien « Voir tout le journal » garde une cible tactile de 44 px", async () => {
    await ready();
    expect(await screen.findByRole("link", { name: "Voir tout le journal" })).toHaveClass("coarse:min-h-touch");
  });

  it("disposition : la grille passe de une colonne à deux puis trois, et l'activité reste à droite en grand écran", async () => {
    await ready();
    const grid = screen.getByRole("heading", { name: "Activité récente" }).closest(".grid.xl\\:grid-cols-3") as HTMLElement;
    expect(grid).not.toBeNull();
    expect(grid.firstElementChild).toHaveClass("xl:col-span-2");
  });
});

describe("Tableau de bord — chargement, vide, erreur", () => {
  it("chargement (?etat=chargement) : squelette annoncé une seule fois, aucun chiffre, titre déjà présent", async () => {
    renderAt("/?etat=chargement");
    expect(screen.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeInTheDocument();
    const label = await screen.findByText("Chargement du tableau de bord");
    expect(label.closest("[role=status]")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("group", { name: "Chiffres clés" })).not.toBeInTheDocument();
    // L'état de chargement reste en place (la requête ne se termine pas).
    await new Promise((r) => setTimeout(r, 60));
    expect(screen.getByText("Chargement du tableau de bord")).toBeInTheDocument();
  });

  it("vide (?etat=vide) : explique le premier usage et propose d'ajouter un équipement", async () => {
    renderAt("/?etat=vide");
    expect(await screen.findByRole("heading", { name: "Aucun équipement dans le parc" })).toBeInTheDocument();
    expect(screen.getByText(/Ajoutez le premier équipement, ou importez un fichier/)).toBeInTheDocument();
    const cta = screen.getAllByRole("link", { name: "Ajouter un équipement" });
    expect(cta.length).toBeGreaterThan(0);
    expect(screen.queryByRole("group", { name: "Chiffres clés" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Activité récente" })).not.toBeInTheDocument();
  });

  it("erreur (?etat=erreur) : message annoncé, bouton « Réessayer », rien d'autre n'est affiché", async () => {
    renderAt("/?etat=erreur");
    expect(await screen.findByText("Le tableau de bord n'a pas pu être chargé")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Chiffres clés" })).not.toBeInTheDocument();
  });

  it("« Réessayer » relance le chargement (il échoue de nouveau tant que l'aperçu d'erreur est forcé)", async () => {
    renderAt("/?etat=erreur");
    await userEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(screen.getByText("Le tableau de bord n'a pas pu être chargé")).toBeInTheDocument());
  });

  it("indépendance : sans aucune entrée d'audit, les chiffres s'affichent et seule la carte d'activité est vide", async () => {
    await ready("/", { ...mockDb, auditLogs: [] });
    expect(await screen.findByText("Aucune activité récente.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Chiffres clés" })).toBeInTheDocument();
  });
});
