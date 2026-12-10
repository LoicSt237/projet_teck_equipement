import { render, screen, waitFor, within } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../app/AppRoutes";
import { createTokenStore, REFRESH_TOKEN_KEY } from "../api/tokens";
import { ToastProvider } from "../components/ui/Toast";
import { readConfig } from "../config/appConfig";
import { MockDataProvider, useResource, type RemoteLoader } from "../data/providers";
import { mockDb } from "../data/mock";
import type { Role, User } from "../data/types";
import { ThemeProvider } from "../theme/ThemeProvider";
import { ScreenBoundary } from "./RouteGuards";
import { SessionProvider } from "./SessionProvider";

import equipmentsPage from "../test/fixtures/api/equipments-page.json";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });

vi.setConfig({ testTimeout: 20_000 });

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

/** Faux serveur de session : /auth/refresh délivre un jeton, /users/me renvoie un utilisateur du rôle demandé. */
function sessionServer(role: Role) {
  const me: User = { ...mockDb.users[0], id: `u-${role}`, role, firstName: "Test", lastName: role };
  return vi.fn(async (url: string) => {
    if (url.endsWith("/auth/refresh")) return json(200, { success: true, data: { accessToken: "acces" } });
    if (url.endsWith("/users/me")) return json(200, { success: true, data: me });
    // Liste du parc : réponse réelle de l'API (utilisée par les tests d'actions masquées).
    if (/\/equipments(\?|$)/.test(url)) return json(200, { success: true, data: equipmentsPage.data, meta: equipmentsPage.meta });
    return json(404, { success: false, error: { code: "ROUTE_NOT_FOUND", message: "x" } });
  }) as unknown as typeof fetch;
}

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderApp(path: string, options: { role?: Role; loggedIn?: boolean } = {}) {
  const { role = "ADMIN", loggedIn = true } = options;
  const tokens = createTokenStore(memoryStorage(loggedIn ? { [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" } : {}));
  return render(
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider config={apiConfig} tokens={tokens} fetchImpl={sessionServer(role)}>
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
}
const nav = () => screen.getAllByRole("navigation", { name: "Navigation principale" })[0];

describe("mode api : visiteur sans session", () => {
  it("une route protégée redirige vers la connexion en mémorisant l'adresse demandée", async () => {
    renderApp("/equipements?q=dell", { loggedIn: false });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/connexion?retour=%2Fequipements%3Fq%3Ddell"));
    expect(await screen.findByRole("heading", { name: "Connexion" })).toBeInTheDocument();
  });

  it("une adresse inconnue redirige aussi vers la connexion (pas de 404 pour un visiteur)", async () => {
    renderApp("/cette-page-n-existe-pas", { loggedIn: false });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/connexion?retour="));
    expect(screen.queryByText("Page introuvable")).not.toBeInTheDocument();
  });

  it("la connexion et l'inscription restent accessibles sans session", async () => {
    renderApp("/inscription", { loggedIn: false });
    expect(await screen.findByRole("heading", { name: /Créer|Inscription/ })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/inscription");
  });

  it("pendant la restauration de la session, une attente est annoncée (pas de flash de connexion)", () => {
    renderApp("/equipements");
    expect(screen.getByText("Chargement de votre session…")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Connexion" })).not.toBeInTheDocument();
  });
});

describe("mode api : routes selon le rôle", () => {
  it("l'administrateur ouvre la liste des utilisateurs", async () => {
    renderApp("/utilisateurs", { role: "ADMIN" });
    expect(await screen.findByRole("heading", { level: 1, name: "Utilisateurs" })).toBeInTheDocument();
  });

  it.each(["/utilisateurs", "/audit", "/inventaires", "/categories", "/etiquettes", "/equipements/nouveau", "/equipements/abc/modifier"])("un employé qui ouvre %s voit la page introuvable, sans mention de ses droits", async (path) => {
    renderApp(path, { role: "EMPLOYE" });
    expect(await screen.findByRole("heading", { level: 1, name: "Page introuvable" })).toBeInTheDocument();
    expect(screen.queryByText(/Accès refusé/)).not.toBeInTheDocument();
    expect(screen.queryByText(/rôle/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au tableau de bord" })).toHaveAttribute("href", "/");
  });

  it("l'URL reste celle demandée (aucune redirection qui trahirait la différence avec une route inconnue)", async () => {
    renderApp("/utilisateurs", { role: "EMPLOYE" });
    await screen.findByRole("heading", { name: "Page introuvable" });
    expect(screen.getByTestId("where")).toHaveTextContent("/utilisateurs");
  });

  it("la page est identique pour une route interdite et pour une route inexistante", async () => {
    const forbidden = renderApp("/utilisateurs", { role: "EMPLOYE" });
    await screen.findByRole("heading", { name: "Page introuvable" });
    const forbiddenText = within(document.querySelector("main")!).getByRole("heading").parentElement!.textContent;
    forbidden.unmount();
    renderApp("/route-inexistante", { role: "EMPLOYE" });
    await screen.findByRole("heading", { name: "Page introuvable" });
    expect(within(document.querySelector("main")!).getByRole("heading").parentElement!.textContent).toBe(forbiddenText);
  });

  it("un auditeur ouvre l'audit en lecture mais pas les utilisateurs", async () => {
    const audit = renderApp("/audit", { role: "AUDITEUR" });
    expect(await screen.findByRole("heading", { level: 1, name: "Journal d'audit" })).toBeInTheDocument();
    audit.unmount();
    renderApp("/utilisateurs", { role: "AUDITEUR" });
    expect(await screen.findByRole("heading", { name: "Page introuvable" })).toBeInTheDocument();
  });

  it("un responsable ouvre le formulaire de nouvel équipement", async () => {
    renderApp("/equipements/nouveau", { role: "RESPONSABLE" });
    expect(await screen.findByRole("heading", { level: 1, name: /Nouvel équipement/ })).toBeInTheDocument();
  });
});

describe("mode api : écrans sans équivalent backend", () => {
  it.each(["/rapports", "/maintenance", "/acces-refuse"])("%s affiche la page introuvable, même pour un administrateur", async (path) => {
    renderApp(path, { role: "ADMIN" });
    expect(await screen.findByRole("heading", { level: 1, name: "Page introuvable" })).toBeInTheDocument();
  });

  it("la navigation ne propose ni Maintenance ni Rapports", async () => {
    renderApp("/", { role: "ADMIN" });
    await screen.findByRole("heading", { level: 1 });
    expect(within(nav()).queryByRole("link", { name: "Maintenance" })).not.toBeInTheDocument();
    expect(within(nav()).queryByRole("link", { name: "Rapports" })).not.toBeInTheDocument();
    expect(within(nav()).getByRole("link", { name: "Équipements" })).toBeInTheDocument();
  });

  it("la navigation d'un employé ne liste que ce qu'il peut ouvrir", async () => {
    renderApp("/", { role: "EMPLOYE" });
    await screen.findByRole("heading", { level: 1 });
    for (const hidden of ["Utilisateurs", "Audit", "Inventaires", "Maintenance", "Rapports"]) {
      expect(within(nav()).queryByRole("link", { name: hidden }), hidden).not.toBeInTheDocument();
    }
    for (const shown of ["Équipements", "Affectations", "Départements", "Paramètres"]) {
      expect(within(nav()).getByRole("link", { name: shown }), shown).toBeInTheDocument();
    }
  });

  it("la barre basse mobile garde le scanner au centre sans les inventaires (employé : quatrième entrée = affectations)", async () => {
    renderApp("/", { role: "EMPLOYE" });
    await screen.findByRole("heading", { level: 1 });
    const mobile = screen.getAllByRole("navigation", { name: "Navigation principale" })[1];
    const names = within(mobile).getAllByRole("link").map((l) => l.textContent);
    expect(names).not.toContain("Inventaires");
    expect(names[2]).toBe("Scanner");
    expect(names).toHaveLength(4);
    expect(within(mobile).getByRole("button", { name: "Plus" })).toBeInTheDocument();
  });
});

describe("mode api : 403 de l'API au chargement d'un écran", () => {
  /** Écran minimal dont la ressource réelle répond 403 ; le reste de l'application reste utilisable. */
  function Forbidden403Page() {
    const remote: RemoteLoader<string[]> = async () => {
      throw Object.assign(new Error("interdit"), {});
    };
    void remote;
    const resource = useResource<string[]>("secret:1", () => [], () => false, {
      remote: async (api) => (await api.get<string[]>("/secret")).data,
    });
    return <p>{resource.status === "ready" ? "contenu secret" : "attente"}</p>;
  }

  class Catcher extends Component<{ children: ReactNode }, { crashed: boolean }> {
    state = { crashed: false };
    static getDerivedStateFromError() {
      return { crashed: true };
    }
    render() {
      return this.state.crashed ? <p>erreur non attrapée</p> : this.props.children;
    }
  }

  function renderForbidden(status: number, code: string) {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/refresh")) return json(200, { success: true, data: { accessToken: "acces" } });
      if (url.endsWith("/users/me")) return json(200, { success: true, data: { ...mockDb.users[0], role: "EMPLOYE" } });
      return json(status, { success: false, error: { code, message: "refusé" } });
    }) as unknown as typeof fetch;
    const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
    return render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/secret"]}>
          <SessionProvider config={apiConfig} tokens={tokens} fetchImpl={fetchImpl}>
            <MockDataProvider delayMs={0}>
              <Catcher>
                <Routes>
                  <Route
                    path="/secret"
                    element={
                      <ScreenBoundary>
                        <Forbidden403Page />
                      </ScreenBoundary>
                    }
                  />
                </Routes>
              </Catcher>
            </MockDataProvider>
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
  }

  it("un 403 affiche la page introuvable à la place de l'écran", async () => {
    renderForbidden(403, "FORBIDDEN");
    expect(await screen.findByRole("heading", { level: 1, name: "Page introuvable" })).toBeInTheDocument();
    expect(screen.queryByText("contenu secret")).not.toBeInTheDocument();
  });

  it("une autre erreur (500) ne devient pas une page introuvable : elle reste une erreur d'écran traitée par la page", async () => {
    renderForbidden(500, "INTERNAL_ERROR");
    expect(await screen.findByText("attente")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Page introuvable" })).not.toBeInTheDocument();
  });

  it("une erreur inattendue levée par un écran n'est pas avalée par la frontière : elle remonte", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Broken(): ReactNode {
      throw new Error("bug réel");
    }
    render(
      <Catcher>
        <ScreenBoundary>
          <Broken />
        </ScreenBoundary>
      </Catcher>,
    );
    expect(screen.getByText("erreur non attrapée")).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe("mode api : actions masquées selon le rôle (liste d'équipements)", () => {
  const rowButtons = () => ({
    view: screen.queryAllByRole("link", { name: /^Voir le détail de / }),
    edit: screen.queryAllByRole("link", { name: /^Modifier / }),
    remove: screen.queryAllByRole("button", { name: /^Supprimer / }),
  });

  it("un employé (lecture seule) ne voit que « Voir le détail », ni Modifier, ni Supprimer, ni Ajouter, ni Exporter", async () => {
    renderApp("/equipements", { role: "EMPLOYE" });
    await screen.findByRole("table", { name: "Liste des équipements" }, { timeout: 5000 });
    const b = rowButtons();
    expect(b.view.length).toBeGreaterThan(0);
    expect(b.edit).toHaveLength(0);
    expect(b.remove).toHaveLength(0);
    expect(screen.queryByRole("link", { name: /Ajouter un équipement/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exporter" })).not.toBeInTheDocument();
  });

  it("un auditeur (lecture seule) est traité comme l'employé", async () => {
    renderApp("/equipements", { role: "AUDITEUR" });
    await screen.findByRole("table", { name: "Liste des équipements" }, { timeout: 5000 });
    expect(rowButtons().edit).toHaveLength(0);
    expect(rowButtons().remove).toHaveLength(0);
  });

  it("un responsable voit toutes les actions", async () => {
    renderApp("/equipements", { role: "RESPONSABLE" });
    await screen.findByRole("table", { name: "Liste des équipements" }, { timeout: 5000 });
    const b = rowButtons();
    expect(b.edit.length).toBeGreaterThan(0);
    expect(b.remove.length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Ajouter un équipement/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exporter" })).toBeInTheDocument();
  });
});

describe("champs sans équivalent backend", () => {
  const ABSENT = [/Dernière connexion/i, /verrouillé/i, /LOG-[0-9A-Z]/, /DPT-/, /Responsable du département/i, /adresse MAC/i];

  it.each(["/utilisateurs", "/departements", "/audit", "/equipements/nouveau"])("%s n'affiche aucun champ que l'API ne fournit pas", async (path) => {
    renderApp(path, { role: "ADMIN" });
    await screen.findByRole("heading", { level: 1 }, { timeout: 5000 });
    await waitFor(() => expect(document.querySelector("[aria-busy='true']")).toBeNull(), { timeout: 5000 });
    for (const pattern of ABSENT) expect(document.body.textContent ?? "", String(pattern)).not.toMatch(pattern);
  });
});
