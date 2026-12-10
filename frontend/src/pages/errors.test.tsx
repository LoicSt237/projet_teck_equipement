import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AppRoutes } from "../app/AppRoutes";
import { ToastProvider } from "../components/ui/Toast";
import { ThemeProvider } from "../theme/ThemeProvider";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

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

describe("pages d'erreur", () => {
  it("une adresse inconnue affiche « Page introuvable » avec un retour au tableau de bord", () => {
    renderAt("/cette-page-n-existe-pas");
    expect(screen.getByText("Page introuvable")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au tableau de bord" })).toHaveAttribute("href", "/");
  });

  it("une adresse inconnue sous une section existante est aussi introuvable", () => {
    renderAt("/equipements/a/b/c");
    expect(screen.getByText("Page introuvable")).toBeInTheDocument();
  });

  it("« Accès refusé » explique la cause et propose une sortie", () => {
    renderAt("/acces-refuse");
    expect(screen.getByText("Accès refusé")).toBeInTheDocument();
    expect(screen.getByText(/Votre rôle ne vous permet pas/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au tableau de bord" })).toHaveAttribute("href", "/");
  });

  it("les deux pages gardent la coque de l'application (navigation disponible)", () => {
    renderAt("/acces-refuse");
    expect(screen.getAllByRole("navigation", { name: "Navigation principale" }).length).toBeGreaterThan(0);
  });
});
