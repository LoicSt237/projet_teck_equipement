import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../../theme/ThemeProvider";
import MobileGalleryPage from "./MobileGalleryPage";

vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

const renderPage = () =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/design/mobile"]}>
        <MobileGalleryPage />
      </MemoryRouter>
    </ThemeProvider>,
  );

const frames = () => [...document.querySelectorAll<HTMLElement>("[data-theme]")].filter((el) => el.classList.contains("rounded-[2rem]"));

describe("galerie des maquettes mobiles", () => {
  it("présente tous les écrans attendus, chacun avec son titre", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Maquettes mobiles" })).toBeInTheDocument();
    for (const title of [
      "Navigation",
      "Scanner (scan simple)",
      "Résultat de scan",
      "Pointage d'une campagne",
      "Accueil réduit",
      "Caméra : Caméra refusée (application installée)",
      "Caméra : Aucune caméra",
      "Caméra : Caméra utilisée ailleurs",
      "Caméra : Page non sécurisée (HTTP)",
      "Installer (Chrome, Android)",
      "Installer (Safari, iPhone)",
      "Connexion requise",
      "Mise à jour disponible",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
    }
    expect(frames()).toHaveLength(13);
  });

  it("aucun appel réseau : la galerie vit de données fictives", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderPage();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("la largeur choisie s'applique à chaque cadre (360, 390, 430 px + bordure)", async () => {
    renderPage();
    expect(frames().every((f) => f.style.width === "402px")).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "360 px" }));
    expect(frames().every((f) => f.style.width === "372px")).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "430 px" }));
    expect(frames().every((f) => f.style.width === "442px")).toBe(true);
  });

  it("le thème choisi s'applique aux cadres seuls, pas à la page", async () => {
    renderPage();
    expect(frames().every((f) => f.getAttribute("data-theme") === "light")).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "Sombre" }));
    expect(frames().every((f) => f.getAttribute("data-theme") === "dark")).toBe(true);
    expect(document.documentElement.getAttribute("data-theme")).not.toBe("dark");
  });

  it("le rôle change la barre basse : l'employé n'a pas les inventaires mais garde le scanner au centre", async () => {
    renderPage();
    const nav = () => within(screen.getByRole("region", { name: "Aperçu : Navigation" })).getByRole("navigation", { name: "Navigation principale" });
    expect(within(nav()).getByRole("link", { name: "Inventaires" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Employé" }));
    expect(within(nav()).queryByRole("link", { name: "Inventaires" })).not.toBeInTheDocument();
    expect(within(nav()).getByRole("link", { name: "Scanner" })).toBeInTheDocument();
  });

  it("l'issue du scan se choisit et change la feuille de résultat", async () => {
    renderPage();
    const preview = () => screen.getByRole("region", { name: "Aperçu : Résultat de scan" });
    expect(within(preview()).getByText("Équipement identifié")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Issue du scan"), "outside");
    expect(within(preview()).getByRole("alert")).toHaveTextContent("Hors campagne");
    expect(within(preview()).queryByRole("link", { name: "Ouvrir la fiche complète" })).not.toBeInTheDocument();
  });

  it("chaque cadre est atteignable au clavier (région défilante focalisable)", () => {
    renderPage();
    for (const region of screen.getAllByRole("region").filter((r) => r.className.includes("overflow-y-auto") || r.className.includes("overflow-x-auto"))) {
      expect(region).toHaveAttribute("tabindex", "0");
    }
  });
});
