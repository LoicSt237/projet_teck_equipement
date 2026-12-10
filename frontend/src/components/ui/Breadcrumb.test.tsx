import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Breadcrumb } from "./Breadcrumb";

const renderCrumbs = (items: Parameters<typeof Breadcrumb>[0]["items"]) =>
  render(
    <MemoryRouter>
      <Breadcrumb items={items} />
    </MemoryRouter>,
  );

describe("Breadcrumb", () => {
  it("est un repère de navigation nommé, avec une liste ordonnée", () => {
    renderCrumbs([{ label: "Équipements", to: "/equipements" }, { label: "Informatique", to: "/equipements?categorie=1" }, { label: "SN-0418" }]);
    const nav = screen.getByRole("navigation", { name: "Fil d'Ariane" });
    expect(within(nav).getAllByRole("listitem")).toHaveLength(3);
  });

  it("les étapes intermédiaires sont des liens, la page courante est annoncée et n'est pas un lien", () => {
    renderCrumbs([{ label: "Équipements", to: "/equipements" }, { label: "SN-0418" }]);
    expect(screen.getByRole("link", { name: "Équipements" })).toHaveAttribute("href", "/equipements");
    const current = screen.getByText("SN-0418");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "SN-0418" })).not.toBeInTheDocument();
  });

  it("une étape sans adresse n'est jamais un lien, même au milieu", () => {
    renderCrumbs([{ label: "Parc" }, { label: "Fiche" }]);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("les séparateurs sont décoratifs (masqués aux lecteurs d'écran) et la cible tactile est de 44 px au toucher", () => {
    const { container } = renderCrumbs([{ label: "Équipements", to: "/equipements" }, { label: "Fiche" }]);
    expect(container.querySelectorAll("svg[aria-hidden='true']")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Équipements" })).toHaveClass("coarse:min-h-touch");
  });

  it("un titre très long se replie au lieu de déborder", () => {
    renderCrumbs([{ label: "Équipements", to: "/equipements" }, { label: "x".repeat(200) }]);
    expect(screen.getByText("x".repeat(200))).toHaveClass("break-words");
  });
});
