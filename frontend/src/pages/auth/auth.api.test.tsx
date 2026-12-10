import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../../app/AppRoutes";
import { createTokenStore, REFRESH_TOKEN_KEY } from "../../api/tokens";
import { ToastProvider } from "../../components/ui/Toast";
import { readConfig } from "../../config/appConfig";
import { MockDataProvider } from "../../data/providers";
import { mockDb } from "../../data/mock";
import type { Role, User } from "../../data/types";
import { SessionProvider } from "../../session/SessionProvider";
import { ThemeProvider } from "../../theme/ThemeProvider";

vi.setConfig({ testTimeout: 20_000 });

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });
const failure = (status: number, code: string, message: string, details?: unknown) => json(status, { success: false, error: { code, message, details } });

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

/** Faux backend : comptes en mémoire, mêmes codes d'erreur que l'API. */
function fakeBackend(options: { networkDown?: boolean; rateLimited?: boolean; latencyMs?: number } = {}) {
  const accounts = new Map<string, { password: string; user: User }>();
  const makeUser = (email: string, role: Role, firstName = "Awa", lastName = "Diallo"): User => ({ ...mockDb.users[0], id: `id-${email}`, email, role, firstName, lastName });
  accounts.set("admin@demo.local", { password: "Demo!2026pass", user: makeUser("admin@demo.local", "ADMIN") });
  const calls: Array<{ method: string; path: string; body: unknown }> = [];

  const impl = vi.fn(async (url: string, init: RequestInit) => {
    if (options.networkDown) throw new TypeError("Failed to fetch");
    if (options.latencyMs) await new Promise((resolve) => setTimeout(resolve, options.latencyMs));
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: String(init.method), path, body });
    if (options.rateLimited && path.startsWith("/auth/")) return failure(429, "RATE_LIMITED", "Trop de tentatives");

    if (path === "/auth/login") {
      const account = accounts.get(String(body.email).toLowerCase());
      if (!account || account.password !== body.password) return failure(401, "INVALID_CREDENTIALS", "E-mail ou mot de passe incorrect");
      return json(200, { success: true, data: { accessToken: `acces-${account.user.id}`, refreshToken: `refresh-${account.user.id}-0123456789`, expiresIn: "15m", user: account.user } });
    }
    if (path === "/auth/register") {
      const email = String(body.email).toLowerCase();
      if (accounts.has(email)) return failure(409, "EMAIL_ALREADY_USED", "Cet e-mail est déjà utilisé");
      const user = makeUser(email, "EMPLOYE", body.firstName, body.lastName);
      accounts.set(email, { password: body.password, user });
      return json(201, { success: true, data: user });
    }
    if (path === "/auth/refresh") {
      const id = String(body.refreshToken).replace(/^refresh-(.*)-0123456789$/, "$1");
      return [...accounts.values()].some((a) => a.user.id === id) ? json(200, { success: true, data: { accessToken: `acces-${id}` } }) : failure(401, "INVALID_REFRESH_TOKEN", "Session expirée");
    }
    if (path === "/auth/logout") return json(200, { success: true, data: { loggedOut: true } });
    if (path === "/users/me") {
      const id = String((init.headers as Record<string, string>).Authorization ?? "").replace("Bearer acces-", "");
      const account = [...accounts.values()].find((a) => a.user.id === id);
      return account ? json(200, { success: true, data: account.user }) : failure(401, "UNAUTHORIZED", "Authentification requise");
    }
    return failure(404, "ROUTE_NOT_FOUND", "Route introuvable");
  });
  return { fetchImpl: impl as unknown as typeof fetch, calls, accounts };
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderApp(path: string, backend: ReturnType<typeof fakeBackend>, storage: Storage = memoryStorage()) {
  const tokens = createTokenStore(storage);
  const utils = render(
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider config={apiConfig} tokens={tokens} fetchImpl={backend.fetchImpl}>
          <MockDataProvider delayMs={0}>
            <MemoryRouter initialEntries={[path]}>
              <AppRoutes />
              <Where />
            </MemoryRouter>
          </MockDataProvider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return { ...utils, storage };
}

async function login(email: string, password: string) {
  await userEvent.type(await screen.findByLabelText(/Adresse e-mail/), email);
  await userEvent.type(screen.getByLabelText(/^Mot de passe/), password);
  await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));
}
const where = () => screen.getByTestId("where").textContent;

describe("connexion contre l'API", () => {
  it("identifiants valides : arrivée sur le tableau de bord, jeton de rafraîchissement mémorisé si « Rester connecté »", async () => {
    const backend = fakeBackend();
    const { storage } = renderApp("/connexion", backend);
    await userEvent.click(await screen.findByLabelText("Rester connecté sur cet appareil"));
    await login("admin@demo.local", "Demo!2026pass");
    expect(await screen.findByRole("heading", { level: 1, name: "Tableau de bord" })).toBeInTheDocument();
    expect(where()).toBe("/");
    expect(storage.getItem(REFRESH_TOKEN_KEY)).toMatch(/^refresh-/);
  });

  it("« Rester connecté » décochée : la session ne survit pas au rechargement (jeton non mémorisé)", async () => {
    const backend = fakeBackend();
    const { storage } = renderApp("/connexion", backend);
    await login("admin@demo.local", "Demo!2026pass");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    expect(storage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("identifiants refusés : message identique quel que soit le compte, mot de passe vidé et focalisé, aucun jeton", async () => {
    const backend = fakeBackend();
    const { storage } = renderApp("/connexion", backend);
    await login("admin@demo.local", "mauvais-mot-de-passe");
    expect(await screen.findByText("E-mail ou mot de passe incorrect.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mot de passe/)).toHaveValue("");
    await waitFor(() => expect(screen.getByLabelText(/^Mot de passe/)).toHaveFocus());
    expect(storage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    expect(where()).toBe("/connexion");
    // Un e-mail inconnu donne exactement le même message : on ne révèle pas quels comptes existent.
    await userEvent.clear(screen.getByLabelText(/Adresse e-mail/));
    await userEvent.type(screen.getByLabelText(/Adresse e-mail/), "inconnu@demo.local");
    await userEvent.type(screen.getByLabelText(/^Mot de passe/), "peu-importe");
    await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    expect(await screen.findByText("E-mail ou mot de passe incorrect.")).toBeInTheDocument();
  });

  it("la validation locale d'abord : champs vides, aucune requête envoyée", async () => {
    const backend = fakeBackend();
    renderApp("/connexion", backend);
    await userEvent.click(await screen.findByRole("button", { name: "Se connecter" }));
    expect(await screen.findByText("Saisissez votre adresse e-mail.")).toBeInTheDocument();
    expect(backend.calls).toHaveLength(0);
  });

  it("double clic sur « Se connecter » pendant l'envoi : une seule requête de connexion", async () => {
    const backend = fakeBackend({ latencyMs: 150 });
    renderApp("/connexion", backend);
    await userEvent.type(await screen.findByLabelText(/Adresse e-mail/), "admin@demo.local");
    await userEvent.type(screen.getByLabelText(/^Mot de passe/), "Demo!2026pass");
    await userEvent.dblClick(screen.getByRole("button", { name: "Se connecter" }));
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    expect(backend.calls.filter((c) => c.path === "/auth/login")).toHaveLength(1);
  });

  it("serveur injoignable : message dédié, saisie conservée", async () => {
    const backend = fakeBackend({ networkDown: true });
    renderApp("/connexion", backend);
    await login("admin@demo.local", "Demo!2026pass");
    expect(await screen.findByText("Serveur injoignable")).toBeInTheDocument();
    expect(screen.getByLabelText(/Adresse e-mail/)).toHaveValue("admin@demo.local");
  });

  it("trop de tentatives (429) : invite à patienter", async () => {
    const backend = fakeBackend({ rateLimited: true });
    renderApp("/connexion", backend);
    await login("admin@demo.local", "Demo!2026pass");
    expect(await screen.findByText("Trop de tentatives")).toBeInTheDocument();
  });
});

describe("retour à la page demandée", () => {
  it("un visiteur envoyé à la connexion revient sur la page demandée, avec ses paramètres, après s'être connecté", async () => {
    const backend = fakeBackend();
    renderApp("/equipements?q=dell", backend);
    await waitFor(() => expect(where()).toContain("/connexion?retour="));
    await login("admin@demo.local", "Demo!2026pass");
    await waitFor(() => expect(where()).toBe("/equipements?q=dell"));
    expect(await screen.findByRole("heading", { level: 1, name: "Équipements" })).toBeInTheDocument();
  });

  it.each(["https://pirate.example", "//pirate.example", "javascript:alert(1)"])("une adresse de retour externe (%s) est ignorée : tableau de bord", async (retour) => {
    const backend = fakeBackend();
    renderApp(`/connexion?retour=${encodeURIComponent(retour)}`, backend);
    await login("admin@demo.local", "Demo!2026pass");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    expect(where()).toBe("/");
  });
});

describe("rechargement de la page", () => {
  it("avec un jeton mémorisé, la session est retrouvée sans se reconnecter", async () => {
    const backend = fakeBackend();
    const storage = memoryStorage();
    const first = renderApp("/connexion", backend, storage);
    await userEvent.click(await screen.findByLabelText("Rester connecté sur cet appareil"));
    await login("admin@demo.local", "Demo!2026pass");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    first.unmount();

    renderApp("/equipements", backend, storage);
    expect(await screen.findByRole("heading", { level: 1, name: "Équipements" })).toBeInTheDocument();
    expect(where()).toBe("/equipements");
  });
});

describe("inscription contre l'API", () => {
  async function fillRegister(email: string) {
    await userEvent.type(await screen.findByLabelText(/Prénom/), "Fatou");
    await userEvent.type(screen.getByLabelText(/^Nom/), "Camara");
    await userEvent.type(screen.getByLabelText(/Adresse e-mail/), email);
    await userEvent.type(screen.getByLabelText(/^Mot de passe/), "Secret!2024");
    await userEvent.click(screen.getByRole("button", { name: /Créer (mon|un) compte|Créer le compte|S'inscrire/ }));
  }

  it("crée un compte Employé puis connecte immédiatement : tableau de bord", async () => {
    const backend = fakeBackend();
    renderApp("/inscription", backend);
    await fillRegister("fatou@exemple.test");
    expect(await screen.findByRole("heading", { level: 1, name: "Tableau de bord" })).toBeInTheDocument();
    const register = backend.calls.find((c) => c.path === "/auth/register")!;
    expect(register.body).toEqual({ email: "fatou@exemple.test", password: "Secret!2024", firstName: "Fatou", lastName: "Camara" });
    expect(backend.accounts.get("fatou@exemple.test")!.user.role).toBe("EMPLOYE");
    expect(backend.calls.some((c) => c.path === "/auth/login")).toBe(true);
  });

  it("e-mail déjà utilisé (409) : erreur sous le champ e-mail qui reçoit le focus, aucune connexion", async () => {
    const backend = fakeBackend();
    renderApp("/inscription", backend);
    await fillRegister("admin@demo.local");
    expect(await screen.findByText(/Un compte existe déjà avec cette adresse e-mail/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/Adresse e-mail/)).toHaveFocus());
    expect(backend.calls.some((c) => c.path === "/auth/login")).toBe(false);
    expect(where()).toBe("/inscription");
  });

  it("rôle forcé à Employé : le formulaire n'envoie aucun rôle", async () => {
    const backend = fakeBackend();
    renderApp("/inscription", backend);
    await fillRegister("nouveau@exemple.test");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    expect(JSON.stringify(backend.calls.find((c) => c.path === "/auth/register")!.body)).not.toMatch(/role/i);
  });
});

describe("menu du compte et déconnexion", () => {
  async function openAccountMenu() {
    await userEvent.click(await screen.findByRole("button", { name: "Menu du compte" }));
  }
  async function loggedIn(backend = fakeBackend()) {
    const utils = renderApp("/connexion", backend);
    await userEvent.click(await screen.findByLabelText("Rester connecté sur cet appareil"));
    await login("admin@demo.local", "Demo!2026pass");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    return { backend, ...utils };
  }

  it("le menu affiche le nom, l'e-mail et le rôle en toutes lettres de l'utilisateur connecté", async () => {
    await loggedIn();
    await openAccountMenu();
    expect(screen.getByText("Awa Diallo")).toBeInTheDocument();
    expect(screen.getByText("admin@demo.local")).toBeInTheDocument();
    expect(screen.getByText("Administrateur")).toBeInTheDocument();
  });

  it("l'en-tête du menu n'est pas une action : la liste des actions ne contient que les entrées du menu", async () => {
    await loggedIn();
    await openAccountMenu();
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Mon profil", "Se déconnecter"]);
  });

  it("« Se déconnecter » : retour à la connexion, jetons effacés, jeton révoqué côté serveur", async () => {
    const { backend, storage } = await loggedIn();
    expect(storage.getItem(REFRESH_TOKEN_KEY)).not.toBeNull();
    await openAccountMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Se déconnecter" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Connexion" })).toBeInTheDocument();
    expect(where()).toBe("/connexion");
    await waitFor(() => expect(storage.getItem(REFRESH_TOKEN_KEY)).toBeNull());
    await waitFor(() => expect(backend.calls.some((c) => c.path === "/auth/logout")).toBe(true));
    const call = backend.calls.find((c) => c.path === "/auth/logout")!;
    expect(call.body).toMatchObject({ refreshToken: expect.stringMatching(/^refresh-/) });
  });

  it("après la déconnexion, la connexion ne ramène pas à la page quittée (aucune adresse de retour)", async () => {
    await loggedIn();
    await openAccountMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Se déconnecter" }));
    await screen.findByRole("heading", { level: 1, name: "Connexion" });
    expect(where()).not.toContain("retour");
  });

  it("après la déconnexion, une page protégée redirige vers la connexion", async () => {
    const { unmount, backend } = await loggedIn();
    await openAccountMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Se déconnecter" }));
    await screen.findByRole("heading", { level: 1, name: "Connexion" });
    unmount();
    renderApp("/equipements", backend);
    await waitFor(() => expect(where()).toContain("/connexion?retour="));
  });

  it("serveur injoignable pendant la déconnexion : la session locale est quand même fermée", async () => {
    const backend = fakeBackend();
    const { storage } = renderApp("/connexion", backend);
    await userEvent.click(await screen.findByLabelText("Rester connecté sur cet appareil"));
    await login("admin@demo.local", "Demo!2026pass");
    await screen.findByRole("heading", { level: 1, name: "Tableau de bord" });
    (backend.fetchImpl as unknown as { mockImplementation: (f: () => never) => void }).mockImplementation(() => {
      throw new TypeError("Failed to fetch");
    });
    await openAccountMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Se déconnecter" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Connexion" })).toBeInTheDocument();
    expect(storage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });
});
