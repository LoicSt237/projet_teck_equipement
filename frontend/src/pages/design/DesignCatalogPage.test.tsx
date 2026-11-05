import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../../app/AppRoutes";
import { themes, contrast } from "../../design/tokens";
import { CATALOG_GROUPS } from "./DesignCatalogPage";
import { ToastProvider } from "../../components/ui/Toast";
import { ThemeProvider } from "../../theme/ThemeProvider";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

function renderCatalog() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={["/design"]}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("catalogue de design (/design)", () => {
  it("s'affiche sans données, sans connexion et sans appel réseau", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderCatalog();
    expect(screen.getByRole("heading", { level: 1, name: "Catalogue de design" })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each([
    "Couleurs",
    "Hiérarchie typographique",
    "Espacement, rayons et élévations",
    "Boutons",
    "Champs de formulaire",
    "Badges de statut",
    "Tableau (cartes sur mobile) et pagination",
    "Onglets, menu et infobulle",
    "Modale, tiroir et notifications",
    "États d'écran : chargement, vide, erreur",
    "Graphiques",
  ])("présente la section « %s »", (title) => {
    renderCatalog();
    expect(screen.getByRole("heading", { level: 3, name: title })).toBeInTheDocument();
  });

  describe("structure et sommaire", () => {
    it("regroupe les sections en Fondations puis Composants (titres de niveau 2)", () => {
      renderCatalog();
      const groups = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
      expect(groups).toEqual(["Fondations", "Composants"]);
    });

    it("le sommaire propose un lien d'ancre vers chaque section, et chaque ancre existe dans la page", () => {
      renderCatalog();
      const nav = screen.getByRole("navigation", { name: "Sections du catalogue" });
      const sections = CATALOG_GROUPS.flatMap((g) => g.sections);
      expect(sections.length).toBe(11);
      for (const s of sections) {
        const link = within(nav).getByRole("link", { name: s.short });
        expect(link).toHaveAttribute("href", `#${s.id}`);
        expect(document.getElementById(s.id), `ancre #${s.id} introuvable`).not.toBeNull();
      }
    });

    it("le sommaire ne passe en colonne qu'à partir de 1536 px : à 1280 px il écraserait le tableau (~712 px de contenu)", () => {
      renderCatalog();
      const nav = screen.getByRole("navigation", { name: "Sections du catalogue" });
      expect(nav).toHaveClass("2xl:self-start");
      expect(nav.className).not.toMatch(/(^|\s)xl:/);
      const grid = nav.parentElement!;
      expect(grid).toHaveClass("2xl:grid");
      expect(grid.className).not.toMatch(/(^|\s)xl:grid/);
    });

    it("le sommaire précède le contenu dans l'ordre du DOM (focus et lecture alignés sur l'ordre visuel)", () => {
      renderCatalog();
      const nav = screen.getByRole("navigation", { name: "Sections du catalogue" });
      const first = document.getElementById("couleurs")!;
      expect(nav.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("un seul sélecteur de thème est visible par taille d'écran : celui de la page est réservé au mobile", () => {
      renderCatalog();
      const main = screen.getByRole("main");
      expect(within(main).getAllByRole("group", { name: "Thème d'affichage" })[0]).toHaveClass("sm:hidden");
    });
  });

  describe("jetons de couleur", () => {
    it("liste valeur et contraste pour chaque jeton, en clair et en sombre", () => {
      renderCatalog();
      const table = screen.getByRole("table", { name: /Jetons de couleur/ });
      const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
      expect(headers).toEqual(["Jeton", "Rôle", "Clair", "Sombre"]);
      const textRow = within(table).getByText("text-muted").closest("tr")!;
      const light = contrast(themes.light["text-muted"], themes.light.surface).toFixed(2).replace(".", ",");
      const dark = contrast(themes.dark["text-muted"], themes.dark.surface).toFixed(2).replace(".", ",");
      expect(textRow).toHaveTextContent(`${light}:1`);
      expect(textRow).toHaveTextContent(`${dark}:1`);
    });

    it("affiche tous les jetons de couleur des thèmes (aucun oublié)", () => {
      renderCatalog();
      const table = screen.getByRole("table", { name: /Jetons de couleur/ });
      for (const name of ["background", "surface", "text", "primary", "on-primary", "danger", "focus-ring", "chart-1", "chart-5"]) {
        expect(within(table).getByText(name)).toBeInTheDocument();
      }
    });
  });

  describe("vue clair et sombre côte à côte", () => {
    it("est désactivée par défaut : un seul exemplaire de chaque démonstration", () => {
      renderCatalog();
      expect(screen.queryByRole("group", { name: "Thème clair" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "Ajouter" }).length).toBeGreaterThan(0);
      expect(screen.getAllByRole("button", { name: "Supprimer" })).toHaveLength(3);
    });

    it("affiche les sections compatibles dans un volet clair et un volet sombre", async () => {
      renderCatalog();
      await userEvent.click(screen.getByRole("switch", { name: "Clair et sombre côte à côte" }));
      const light = screen.getAllByRole("group", { name: "Thème clair" });
      const dark = screen.getAllByRole("group", { name: "Thème sombre" });
      expect(light.length).toBeGreaterThanOrEqual(5);
      expect(dark).toHaveLength(light.length);
      expect(light[0]).toHaveAttribute("data-theme", "light");
      expect(dark[0]).toHaveAttribute("data-theme", "dark");
      expect(screen.getAllByRole("button", { name: "Supprimer" })).toHaveLength(6);
    });

    it("ne double pas les sections qui ouvrent un calque (modale, menu) : un seul exemplaire", async () => {
      renderCatalog();
      await userEvent.click(screen.getByRole("switch", { name: "Clair et sombre côte à côte" }));
      expect(screen.getAllByRole("button", { name: "Ouvrir la modale de suppression" })).toHaveLength(1);
    });
  });

  it("montre chaque variante de bouton dans ses états repos, désactivé et chargement, avec son mode d'emploi", () => {
    renderCatalog();
    const section = screen.getByRole("region", { name: "Boutons" });
    const names = ["Ajouter", "Exporter", "Voir l'historique", "Supprimer"];
    for (const name of names) {
      const buttons = within(section).getAllByRole("button", { name: new RegExp(`^${name}`) });
      expect(buttons).toHaveLength(4); // repos, désactivé, chargement, compact
      expect(buttons.filter((b) => (b as HTMLButtonElement).disabled)).toHaveLength(1);
      expect(buttons.filter((b) => b.getAttribute("aria-busy") === "true")).toHaveLength(1);
    }
    // Quand l'utiliser : une phrase par variante.
    expect(within(section).getByText(/L'action attendue de l'écran, une seule à la fois/)).toBeInTheDocument();
    expect(within(section).getByText(/précéder d'une confirmation qui nomme l'objet/)).toBeInTheDocument();
  });

  describe("aperçu des états d'écran", () => {
    it("explique le paramètre ?etat= et propose les trois états sur la liste des équipements", () => {
      renderCatalog();
      const section = screen.getByRole("region", { name: "États d'écran : chargement, vide, erreur" });
      expect(within(section).getByRole("link", { name: "vide" })).toHaveAttribute("href", "/equipements?etat=vide");
      expect(within(section).getByRole("link", { name: "chargement" })).toHaveAttribute("href", "/equipements?etat=chargement");
      expect(within(section).getByRole("link", { name: "erreur" })).toHaveAttribute("href", "/equipements?etat=erreur");
    });
  });

  describe("hiérarchie typographique", () => {
    it("présente chaque rôle avec son usage, dont les deux rôles d'identifiant du parc", () => {
      renderCatalog();
      const section = screen.getByRole("region", { name: "Hiérarchie typographique" });
      for (const role of ["display", "h1", "h2", "h3", "body-lg", "body", "caption", "identifier", "identifier-lg", "label-mono"]) {
        expect(within(section).getByText(role, { selector: "span" })).toBeInTheDocument();
      }
      expect(within(section).getByText("Numéro de série, code d'inventaire")).toBeInTheDocument();
    });

    it("montre l'identifiant comme signature dans une fiche en situation", () => {
      renderCatalog();
      const specimen = screen.getAllByText("SN-2026-00418").find((el) => el.className.includes("text-identifier-lg"));
      expect(specimen).toBeDefined();
      expect(specimen).toHaveClass("font-mono");
      expect(specimen!.className).not.toMatch(/uppercase/);
    });
  });

  describe("copie claire", () => {
    it("aucun libellé de designer comme « Repos », « Survolez-moi » ou « Option désactivée » sur un bouton ou un champ", () => {
      renderCatalog();
      for (const bad of ["Survolez-moi", "Option désactivée", "Champ désactivé", "Interrupteur désactivé", "Valeur verrouillée"]) {
        expect(screen.queryByText(bad)).not.toBeInTheDocument();
      }
      expect(screen.queryByRole("button", { name: "Repos" })).not.toBeInTheDocument();
    });

    it("l'erreur de champ dit quoi faire, pas seulement ce qui manque", () => {
      renderCatalog();
      expect(screen.getByText("Saisissez le numéro de série inscrit sur l'équipement.")).toBeInTheDocument();
    });

    it("un champ désactivé explique pourquoi", () => {
      renderCatalog();
      expect(screen.getByLabelText("Code d'inventaire")).toBeDisabled();
      expect(screen.getByText("Généré automatiquement, non modifiable.")).toBeInTheDocument();
    });

    it("distingue le premier usage (« Aucun équipement dans le parc ») de l'absence de résultat", () => {
      renderCatalog();
      expect(screen.getAllByRole("heading", { name: "Aucun équipement dans le parc" }).length).toBeGreaterThan(0);
      expect(screen.getByRole("heading", { name: "Aucun résultat" })).toBeInTheDocument();
      expect(screen.getByText(/Modifiez la recherche ou effacez les filtres/)).toBeInTheDocument();
    });

    it("l'état d'erreur ne suppose pas la cause et propose un recours", () => {
      renderCatalog();
      expect(screen.queryByText(/connexion/i)).not.toBeInTheDocument();
      expect(screen.getByText(/prévenez un administrateur/)).toBeInTheDocument();
    });

    it("la modale de suppression nomme l'objet, dit la conséquence une seule fois et nomme l'action sur le bouton", async () => {
      renderCatalog();
      await userEvent.click(screen.getByRole("button", { name: "Ouvrir la modale de suppression" }));
      const dialog = screen.getByRole("dialog", { name: "Supprimer « Portable Dell Latitude » (SN-0418) ?" });
      expect(dialog).toHaveAccessibleDescription(/supprimée définitivement/);
      expect(within(dialog).getByRole("button", { name: "Supprimer l'équipement" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Annuler" })).toBeInTheDocument();
      // « définitif » ne doit pas être contredit ni répété dans un corps redondant.
      expect(within(dialog).queryByText(/est conservé/)).not.toBeInTheDocument();
      expect(dialog.querySelectorAll("p").length).toBe(1);
    });

    it("le tiroir de filtres affiche des libellés français, jamais les clés techniques", async () => {
      renderCatalog();
      await userEvent.click(screen.getByRole("button", { name: "Ouvrir le tiroir de filtres" }));
      const drawer = screen.getByRole("dialog", { name: "Filtrer les équipements" });
      const options = within(drawer).getAllByRole("option").map((o) => o.textContent);
      for (const raw of ["available", "assigned", "maintenance", "lost", "retired", "incomplete"]) {
        expect(options).not.toContain(raw);
      }
      expect(options).toEqual(expect.arrayContaining(["Disponible", "Affecté", "En maintenance", "Perdu", "Réformé", "À compléter"]));
      expect(within(drawer).getByRole("button", { name: "Appliquer les filtres" })).toBeInTheDocument();
      expect(within(drawer).getByRole("button", { name: "Effacer les filtres" })).toBeInTheDocument();
    });

    it("l'infobulle et le menu ont un nom qui dit à quoi ils servent", () => {
      renderCatalog();
      expect(screen.getByRole("button", { name: "Actions pour Portable Dell Latitude" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Numéro de série" })).toBeInTheDocument();
    });

    it("annonce le chargement en nommant ce qui charge", () => {
      renderCatalog();
      expect(screen.getByText("Chargement des équipements")).toBeInTheDocument();
    });
  });

  it("montre un champ en état d'erreur avec son message", () => {
    renderCatalog();
    expect(screen.getByLabelText(/Numéro de série/)).toHaveAttribute("aria-invalid", "true");
  });

  it("liste tous les statuts d'équipement", () => {
    renderCatalog();
    const section = screen.getByRole("region", { name: "Badges de statut" });
    for (const label of ["Disponible", "Affecté", "En maintenance", "Perdu", "Réformé", "À compléter"]) {
      expect(within(section).getByText(label)).toBeInTheDocument();
    }
  });

  it("permet de basculer le thème depuis le catalogue", async () => {
    renderCatalog();
    const main = screen.getByRole("main");
    await userEvent.click(within(main).getByRole("button", { name: "Thème sombre" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    await userEvent.click(within(main).getByRole("button", { name: "Thème clair" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });

  it("ouvre une modale depuis le catalogue", async () => {
    renderCatalog();
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir la modale de suppression" }));
    expect(screen.getByRole("dialog", { name: /Supprimer « Portable Dell Latitude »/ })).toBeInTheDocument();
  });
});
