import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "./app/AppRoutes";
import { NAV_ITEMS } from "./app/nav";
import { ToastProvider } from "./components/ui/Toast";
import { ThemeProvider } from "./theme/ThemeProvider";

function renderAt(path: string) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

describe("coque d'application", () => {
  it("affiche la barre latérale (bureau) ET la barre basse (mobile), l'affichage étant piloté par les points de rupture", () => {
    renderAt("/");
    const navs = screen.getAllByRole("navigation", { name: "Navigation principale" });
    expect(navs).toHaveLength(2);
    const sidebar = navs.find((n) => n.closest("aside"))!;
    const bottom = navs.find((n) => !n.closest("aside"))!;
    expect(sidebar.closest("aside")).toHaveClass("hidden", "lg:flex");
    expect(bottom).toHaveClass("lg:hidden");
  });

  it("la barre latérale liste toutes les destinations ; la barre basse en montre 4 (scanner au centre) + « Plus »", () => {
    renderAt("/");
    const navs = screen.getAllByRole("navigation", { name: "Navigation principale" });
    const sidebar = navs.find((n) => n.closest("aside"))!;
    const bottom = navs.find((n) => !n.closest("aside"))!;
    expect(within(sidebar).getAllByRole("link")).toHaveLength(NAV_ITEMS.length);
    expect(within(bottom).getAllByRole("link")).toHaveLength(4);
    expect(within(bottom).getByRole("button", { name: /Plus/ })).toBeInTheDocument();
  });

  it("la barre basse place le scanner au centre et n'abrège pas par une coupure : libellés courts, aucun tronqué, césure en dernier recours", () => {
    renderAt("/");
    const bottom = screen.getAllByRole("navigation", { name: "Navigation principale" }).find((n) => !n.closest("aside"))!;
    const links = within(bottom).getAllByRole("link");
    // Ordre visuel : Accueil, Parc, Scanner (au milieu des cinq emplacements), Inventaires, puis « Plus ».
    expect(links.map((l) => l.textContent)).toEqual(["Accueil", "Parc", "Scanner", "Inventaires"]);
    const entries = within(bottom).getAllByRole("listitem");
    expect(entries).toHaveLength(5);
    expect(within(entries[2]).getByRole("link", { name: "Scanner" })).toBeInTheDocument();
    expect(within(entries[4]).getByRole("button", { name: "Plus" })).toBeInTheDocument();
    for (const link of links.filter((l) => l.textContent !== "Scanner")) {
      const label = link.querySelector("span")!;
      expect(label.className).not.toMatch(/truncate/);
      expect(label).toHaveAttribute("lang", "fr");
    }
    // Les zones sûres (indicateur de geste, encoche en paysage) sont réservées.
    expect(bottom.className).toContain("env(safe-area-inset-bottom)");
    expect(bottom.className).toContain("env(safe-area-inset-left)");
  });

  it("le scanner reste à un geste depuis une fiche d'équipement", () => {
    renderAt("/equipements/eq-1");
    const bottom = screen.getAllByRole("navigation", { name: "Navigation principale" }).find((n) => !n.closest("aside"))!;
    expect(within(bottom).getByRole("link", { name: "Scanner" })).toHaveAttribute("href", "/scanner");
    expect(within(bottom).getByRole("link", { name: "Parc" })).toHaveAttribute("aria-current", "page");
  });

  it("marque l'entrée de navigation active de la page courante", () => {
    renderAt("/equipements");
    const sidebar = screen.getAllByRole("navigation", { name: "Navigation principale" }).find((n) => n.closest("aside"))!;
    expect(within(sidebar).getByRole("link", { name: "Équipements" })).toHaveAttribute("aria-current", "page");
    expect(within(sidebar).getByRole("link", { name: "Tableau de bord" })).not.toHaveAttribute("aria-current");
  });

  it("« Plus » ouvre le tiroir avec les destinations secondaires", async () => {
    renderAt("/");
    await userEvent.click(screen.getByRole("button", { name: /Plus/ }));
    const drawer = screen.getByRole("dialog", { name: "Navigation" });
    // Tout ce que la barre basse ne montre pas (la barre : Accueil, Parc, Scanner, Inventaires).
    for (const item of NAV_ITEMS.filter((i) => !["/", "/equipements", "/scanner", "/inventaires"].includes(i.to))) {
      expect(within(drawer).getByRole("link", { name: item.label })).toBeInTheDocument();
    }
    expect(within(drawer).queryByRole("link", { name: "Scanner" })).not.toBeInTheDocument();
  });

  it("le sélecteur de thème change le thème appliqué et le mémorise", async () => {
    renderAt("/");
    // Plusieurs sélecteurs existent (barre haute + tiroir) : on utilise celui de la barre haute.
    // Le <header> d'une page (dans <main>) n'est pas la bannière de l'application : on cible celle de la coque.
    const banner = screen.getAllByRole("banner").find((h) => !h.closest("main"))!;
    await userEvent.click(within(banner).getByRole("button", { name: "Thème sombre" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(window.localStorage.getItem("equipcore-theme")).toBe("dark");
    await userEvent.click(within(banner).getByRole("button", { name: "Thème clair" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });

  it("offre un lien d'évitement vers le contenu", () => {
    renderAt("/");
    expect(screen.getByRole("link", { name: "Aller au contenu" })).toHaveAttribute("href", "#contenu");
  });

  it("la page de connexion s'affiche sans la coque de l'application (ni barre latérale, ni barre basse)", () => {
    renderAt("/connexion");
    expect(screen.getByRole("heading", { level: 1, name: "Connexion" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Navigation principale" })).not.toBeInTheDocument();
  });

  it("la page d'inscription est accessible et renvoie vers la connexion", () => {
    renderAt("/inscription");
    expect(screen.getByRole("heading", { level: 1, name: "Créer un compte" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/connexion");
  });

  it("« Se déconnecter » dans le menu du compte ramène à la connexion", async () => {
    renderAt("/");
    await userEvent.click(screen.getByRole("button", { name: "Menu du compte" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Se déconnecter" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Connexion" })).toBeInTheDocument();
  });

  it("une adresse inconnue affiche « Page introuvable » avec un lien de retour", () => {
    renderAt("/n-importe-quoi");
    expect(screen.getByRole("heading", { name: "Page introuvable" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au tableau de bord" })).toHaveAttribute("href", "/");
  });
});
