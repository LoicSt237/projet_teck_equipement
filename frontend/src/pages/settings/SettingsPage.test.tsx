import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { MockDataProvider } from "../../data/providers";
import { PERMISSION_ROWS } from "../../data/permissions";
import { THEME_STORAGE_KEY } from "../../theme/theme";
import { ThemeProvider } from "../../theme/ThemeProvider";
import SettingsPage from "./SettingsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderPage(path = "/parametres") {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[path]}>
            <SettingsPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("Préférences — thème", () => {
  it("propose clair, sombre et système, le choix courant est coché", () => {
    renderPage();
    const group = screen.getByRole("group", { name: "Thème de l'interface" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(within(group).getByRole("radio", { name: /Système/ })).toBeChecked();
  });

  it("choisir « Sombre » applique le thème tout de suite et le mémorise", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("radio", { name: /Sombre/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(screen.getByText(/Thème appliqué : sombre/)).toBeInTheDocument();
  });

  it("le choix persiste après rechargement (nouvelle instance de l'application)", async () => {
    const first = renderPage();
    await userEvent.click(screen.getByRole("radio", { name: /Sombre/ }));
    first.unmount();
    document.documentElement.removeAttribute("data-theme");
    renderPage();
    expect(screen.getByRole("radio", { name: /Sombre/ })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("les flèches changent de thème au clavier", async () => {
    renderPage();
    screen.getByRole("radio", { name: /Système/ }).focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("radio", { name: /Sombre/ })).toBeChecked();
  });
});

describe("Sécurité — mot de passe", () => {
  const open = async (path?: string) => {
    renderPage(path);
    await userEvent.click(screen.getByRole("tab", { name: "Sécurité" }));
  };

  it("n'envoie rien si les champs sont vides : erreurs et focus sur le premier", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText("Saisissez votre mot de passe actuel.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez un mot de passe.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveFocus();
  });

  it("refuse une confirmation différente", async () => {
    await open();
    await userEvent.type(screen.getByLabelText(/^Mot de passe actuel/), "ancienmotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Nouveau mot de passe/), "nouveaumotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Confirmer/), "autrechose123", { delay: null });
    await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText("Les deux mots de passe ne correspondent pas.")).toBeInTheDocument();
  });

  it("signale un mot de passe actuel incorrect sur le champ et le vide", async () => {
    await open();
    await userEvent.type(screen.getByLabelText(/^Mot de passe actuel/), "incorrect", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Nouveau mot de passe/), "nouveaumotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Confirmer/), "nouveaumotdepasse", { delay: null });
    await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText("Le mot de passe actuel est incorrect.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveValue("");
  });

  it("un changement valide se confirme et vide le formulaire", async () => {
    await open();
    await userEvent.type(screen.getByLabelText(/^Mot de passe actuel/), "ancienmotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Nouveau mot de passe/), "nouveaumotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Confirmer/), "nouveaumotdepasse", { delay: null });
    await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText("Mot de passe modifié (simulation)", {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveValue(""));
  });

  it("aperçu ?etat=erreur : message général, saisies conservées", async () => {
    await open("/parametres?etat=erreur");
    await userEvent.type(screen.getByLabelText(/^Mot de passe actuel/), "ancienmotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Nouveau mot de passe/), "nouveaumotdepasse", { delay: null });
    await userEvent.type(screen.getByLabelText(/^Confirmer/), "nouveaumotdepasse", { delay: null });
    await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText("Modification impossible", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nouveau mot de passe/)).toHaveValue("nouveaumotdepasse");
  });
});

describe("Rôles et droits", () => {
  it("affiche la matrice avec un texte « Autorisé » / « Non autorisé » (pas la couleur seule)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("tab", { name: "Rôles et droits" }));
    const table = await screen.findByRole("table", { name: "Droits par rôle" });
    expect(within(table).getAllByText("Autorisé").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("Non autorisé").length).toBeGreaterThan(0);
  });

  it("seul l'administrateur gère les utilisateurs ; tout le monde consulte le parc", () => {
    const write = PERMISSION_ROWS.find((r) => r.module === "Utilisateurs" && r.action.startsWith("Créer"))!;
    expect(write.roles).toEqual(["ADMIN"]);
    const read = PERMISSION_ROWS.find((r) => r.module === "Équipements" && r.action === "Consulter")!;
    expect(read.roles).toHaveLength(4);
  });
});
