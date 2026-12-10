import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "../../app/AppRoutes";
import { ToastProvider } from "../ui/Toast";
import { ThemeProvider } from "../../theme/ThemeProvider";
import pkg from "../../../package.json";
import { Footer } from "./Footer";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

describe("Footer", () => {
  it("affiche le produit, la mention de droits de l'année et la version du package", () => {
    render(<Footer />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("EquipCore", { selector: "span" })).toBeInTheDocument();
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} EquipCore`);
    expect(footer).toHaveTextContent(`Version ${pkg.version}`);
  });

  it("ne contient aucun lien vers une page qui n'existe pas", () => {
    render(<Footer />);
    expect(within(screen.getByRole("contentinfo")).queryAllByRole("link")).toHaveLength(0);
  });

  it("réserve sur mobile la hauteur de la barre de navigation basse (sinon elle masquerait le texte)", () => {
    render(<Footer />);
    expect(screen.getByRole("contentinfo").firstElementChild).toHaveClass("pb-24", "lg:pb-4");
  });
});

describe("Footer dans la coque", () => {
  const renderAt = (path: string) =>
    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <AppRoutes />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>,
    );

  it.each(["/", "/equipements", "/parametres", "/acces-refuse", "/une-page-inconnue"])("est présent sous le contenu de %s", (path) => {
    renderAt(path);
    const footer = screen.getByRole("contentinfo");
    const main = screen.getByRole("main");
    // Le pied de page suit le contenu dans le document : jamais avant, jamais dans le contenu.
    expect(main.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main).not.toContainElement(footer);
  });

  it("colle au bas de la fenêtre quand le contenu est court (colonne pleine hauteur, contenu extensible)", () => {
    renderAt("/acces-refuse");
    const main = screen.getByRole("main");
    expect(main).toHaveClass("flex-1");
    expect(main.parentElement).toHaveClass("flex", "min-h-screen", "flex-col");
  });

  it("n'apparaît pas sur les écrans hors coque (connexion)", () => {
    renderAt("/connexion");
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });
});
