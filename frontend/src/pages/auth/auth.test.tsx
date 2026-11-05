import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import LoginPage from "./LoginPage";
import RegisterPage, { EXISTING_EMAIL } from "./RegisterPage";

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderAt(path: string, delayMs = 0) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={delayMs}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/connexion" element={<LoginPage />} />
              <Route path="/inscription" element={<RegisterPage />} />
              <Route path="/" element={<p>Tableau de bord (simulé)</p>} />
            </Routes>
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const email = () => screen.getByLabelText(/Adresse e-mail/);
const password = () => screen.getByLabelText(/^Mot de passe/);
const submit = (name: string | RegExp) => screen.getByRole("button", { name });
/** Alerte du formulaire (la région de notifications, hors <main>, contient un role="alert" permanent et vide). */
const formAlert = () => within(screen.getByRole("main")).findByRole("alert");

describe("Connexion", () => {
  it("présente un titre, des champs étiquetés, le sélecteur de thème et le lien vers l'inscription", () => {
    renderAt("/connexion");
    expect(screen.getByRole("heading", { level: 1, name: "Connexion" })).toBeInTheDocument();
    expect(email()).toHaveAttribute("type", "email");
    expect(email()).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("group", { name: "Thème d'affichage" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Créer un compte" })).toHaveAttribute("href", "/inscription");
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("n'affiche aucune erreur avant toute interaction", () => {
    renderAt("/connexion");
    expect(within(screen.getByRole("main")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("champs obligatoires vides : erreurs sous chaque champ, focus sur le premier, aucun envoi", async () => {
    renderAt("/connexion");
    await userEvent.click(submit("Se connecter"));
    expect(email()).toHaveAttribute("aria-invalid", "true");
    expect(password()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Saisissez votre adresse e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Saisissez votre mot de passe.")).toBeInTheDocument();
    expect(email()).toHaveFocus();
    // Aucun envoi : le bouton n'est pas en chargement et on reste sur la page.
    expect(submit("Se connecter")).not.toHaveAttribute("aria-busy");
    expect(screen.queryByText("Tableau de bord (simulé)")).not.toBeInTheDocument();
  });

  it("e-mail rempli mais mot de passe vide : le focus va sur le mot de passe", async () => {
    renderAt("/connexion");
    await userEvent.type(email(), "awa@equipcore.example");
    await userEvent.click(submit("Se connecter"));
    expect(password()).toHaveFocus();
    expect(email()).not.toHaveAttribute("aria-invalid");
  });

  it("validation en ligne : l'erreur apparaît en quittant le champ, puis disparaît dès que la saisie est correcte", async () => {
    renderAt("/connexion");
    await userEvent.type(email(), "pas-une-adresse");
    expect(screen.queryByText(/pas valide/)).not.toBeInTheDocument(); // pas d'erreur pendant la frappe initiale
    await userEvent.tab(); // blur
    expect(screen.getByText(/pas valide/)).toBeInTheDocument();
    await userEvent.clear(email());
    await userEvent.type(email(), "awa@equipcore.example");
    expect(screen.queryByText(/pas valide/)).not.toBeInTheDocument();
  });

  it("l'erreur est liée au champ pour les lecteurs d'écran (aria-describedby) et annoncée (role alert)", async () => {
    renderAt("/connexion");
    await userEvent.click(submit("Se connecter"));
    const message = screen.getByText("Saisissez votre adresse e-mail.");
    expect(message.closest("[role=alert]")).not.toBeNull();
    expect(email().getAttribute("aria-describedby")).toBe(message.closest("[role=alert]")!.id);
  });

  it("succès : bouton en chargement, puis arrivée sur le tableau de bord avec une confirmation", async () => {
    // Délai long : l'état de chargement doit rester observable même si la machine est chargée.
    renderAt("/connexion", 600);
    await userEvent.type(email(), "awa@equipcore.example");
    await userEvent.type(password(), "motdepasse");
    await userEvent.click(submit("Se connecter"));
    expect(submit(/Se connecter/)).toHaveAttribute("aria-busy", "true");
    expect(await screen.findByText("Tableau de bord (simulé)")).toBeInTheDocument();
    expect(screen.getByText("Connexion réussie")).toBeInTheDocument();
  });

  it("identifiants refusés : même message quel que soit le compte, mot de passe vidé et refocalisé, e-mail conservé", async () => {
    renderAt("/connexion");
    await userEvent.type(email(), "awa@equipcore.example");
    await userEvent.type(password(), "incorrect");
    await userEvent.click(submit("Se connecter"));
    const alert = await formAlert();
    expect(alert).toHaveTextContent("E-mail ou mot de passe incorrect.");
    expect(alert).toHaveTextContent("Vérifiez votre saisie puis réessayez.");
    expect(password()).toHaveValue("");
    // Un seul message : le champ vidé par le système n'est pas, en plus, signalé comme « manquant ».
    expect(screen.queryByText("Saisissez votre mot de passe.")).not.toBeInTheDocument();
    expect(password()).not.toHaveAttribute("aria-invalid");
    await waitFor(() => expect(password()).toHaveFocus());
    expect(email()).toHaveValue("awa@equipcore.example");
    expect(screen.queryByText("Tableau de bord (simulé)")).not.toBeInTheDocument();
  });

  it("un envoi répété (Entrée enfoncée, double clic) n'est traité qu'une fois", async () => {
    renderAt("/connexion", 80);
    await userEvent.type(email(), "awa@equipcore.example");
    await userEvent.type(password(), "motdepasse{Enter}{Enter}{Enter}");
    await screen.findByText("Tableau de bord (simulé)");
    expect(screen.getAllByText("Connexion réussie")).toHaveLength(1);
  });

  it("?etat=erreur : serveur injoignable, message général avec recours, formulaire conservé", async () => {
    renderAt("/connexion?etat=erreur");
    await userEvent.type(email(), "awa@equipcore.example");
    await userEvent.type(password(), "motdepasse");
    await userEvent.click(submit("Se connecter"));
    const alert = await formAlert();
    expect(alert).toHaveTextContent("Connexion impossible pour le moment.");
    expect(alert).toHaveTextContent("Réessayez dans un instant.");
    expect(email()).toHaveValue("awa@equipcore.example");
    expect(password()).toHaveValue("motdepasse");
  });

  it("afficher / masquer le mot de passe : bouton à bascule annoncé, le champ change de type", async () => {
    renderAt("/connexion");
    const toggle = screen.getByRole("button", { name: "Afficher le mot de passe" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(password()).toHaveAttribute("type", "password");
    await userEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Masquer le mot de passe" })).toHaveAttribute("aria-pressed", "true");
    expect(password()).toHaveAttribute("type", "text");
  });

  it("ordre de tabulation logique : e-mail, mot de passe, afficher, rester connecté, se connecter", async () => {
    renderAt("/connexion");
    await userEvent.click(email());
    expect(email()).toHaveFocus();
    const order = [password(), screen.getByRole("button", { name: "Afficher le mot de passe" }), screen.getByRole("checkbox"), submit("Se connecter")];
    for (const el of order) {
      await userEvent.tab();
      expect(el).toHaveFocus();
    }
  });

  it("la carte est contenue : pleine largeur sur mobile, bornée à 28 rem au-delà", () => {
    renderAt("/connexion");
    const card = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(card).toHaveClass("w-full", "max-w-md");
  });
});

describe("Inscription", () => {
  const first = () => screen.getByLabelText(/Prénom/);
  const last = () => screen.getByLabelText(/^Nom/);

  it("présente les quatre champs de l'API, dit que le rôle sera Employé et renvoie vers la connexion", () => {
    renderAt("/inscription");
    expect(screen.getByRole("heading", { level: 1, name: "Créer un compte" })).toBeInTheDocument();
    expect(first()).toHaveAttribute("autocomplete", "given-name");
    expect(last()).toHaveAttribute("autocomplete", "family-name");
    expect(password()).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText(/rôle Employé/)).toBeInTheDocument();
    expect(screen.getByText("8 caractères minimum.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/connexion");
  });

  it("formulaire vide : quatre erreurs, focus sur le prénom, aucun envoi", async () => {
    renderAt("/inscription");
    await userEvent.click(submit("Créer mon compte"));
    expect(screen.getByText("Saisissez votre prénom.")).toBeInTheDocument();
    expect(screen.getByText("Saisissez votre nom.")).toBeInTheDocument();
    expect(screen.getByText("Saisissez votre adresse e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez un mot de passe.")).toBeInTheDocument();
    expect(first()).toHaveFocus();
    expect(screen.queryByText("Tableau de bord (simulé)")).not.toBeInTheDocument();
  });

  it("mot de passe trop court : l'aide est remplacée par l'erreur, puis l'aide revient une fois corrigé", async () => {
    renderAt("/inscription");
    await userEvent.type(password(), "court");
    await userEvent.tab();
    expect(screen.getByText("Le mot de passe doit contenir au moins 8 caractères.")).toBeInTheDocument();
    expect(screen.queryByText("8 caractères minimum.")).not.toBeInTheDocument();
    await userEvent.type(password(), "assezlong");
    expect(screen.queryByText(/au moins 8 caractères/)).not.toBeInTheDocument();
    expect(screen.getByText("8 caractères minimum.")).toBeInTheDocument();
  });

  async function fillValid(overrides: { email?: string } = {}) {
    await userEvent.type(first(), "Aïssatou");
    await userEvent.type(last(), "Bâ");
    await userEvent.type(email(), overrides.email ?? "aissatou.ba@equipcore.example");
    await userEvent.type(password(), "motdepasse");
  }

  it("succès : arrivée sur le tableau de bord avec un message de bienvenue au prénom", async () => {
    renderAt("/inscription", 40);
    await fillValid();
    await userEvent.click(submit("Créer mon compte"));
    expect(await screen.findByText("Tableau de bord (simulé)")).toBeInTheDocument();
    expect(screen.getByText("Bienvenue, Aïssatou")).toBeInTheDocument();
  });

  it("e-mail déjà utilisé : erreur sous le champ e-mail (pas un message général), focus dessus, autres champs conservés", async () => {
    renderAt("/inscription");
    await fillValid({ email: EXISTING_EMAIL });
    await userEvent.click(submit("Créer mon compte"));
    const message = await screen.findByText(/Un compte existe déjà avec cette adresse e-mail/);
    expect(email().getAttribute("aria-describedby")).toBe(message.closest("[role=alert]")!.id);
    expect(email()).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(email()).toHaveFocus());
    expect(first()).toHaveValue("Aïssatou");
    // Corriger l'e-mail efface l'erreur du serveur.
    await userEvent.type(email(), "x");
    expect(screen.queryByText(/Un compte existe déjà/)).not.toBeInTheDocument();
  });

  it("?etat=erreur : message général avec recours, saisie conservée", async () => {
    renderAt("/inscription?etat=erreur");
    await fillValid();
    await userEvent.click(submit("Créer mon compte"));
    const alert = await formAlert();
    expect(within(alert).getByText("Création du compte impossible pour le moment.")).toBeInTheDocument();
    expect(first()).toHaveValue("Aïssatou");
  });

  it("noms très longs : acceptés jusqu'à 100 caractères, refusés au-delà", async () => {
    renderAt("/inscription");
    await userEvent.type(last(), "x".repeat(101), { delay: null });
    await userEvent.tab();
    expect(screen.getByText("Le nom ne doit pas dépasser 100 caractères.")).toBeInTheDocument();
  });
});
