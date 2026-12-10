import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/http";
import { createTokenStore, REFRESH_TOKEN_KEY } from "../api/tokens";
import { readConfig } from "../config/appConfig";
import { mockDb } from "../data/mock";
import type { User } from "../data/types";
import { SessionProvider, useApi, useSession } from "./SessionProvider";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });
const mockConfig = readConfig({});

const alice: User = { ...mockDb.users[0], id: "u-alice", email: "alice@exemple.test", firstName: "Alice", lastName: "Martin", role: "RESPONSABLE" };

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

/** Dernier état de session rendu, pour piloter login/logout depuis les tests. */
const holder: { session: ReturnType<typeof useSession> | null } = { session: null };
const controls = () => holder.session!;
function Probe() {
  const session = useSession();
  const api = useApi();
  useEffect(() => {
    holder.session = session;
  });
  return (
    <div>
      <p data-testid="status">{session.status}</p>
      <p data-testid="user">{session.user ? `${session.user.firstName} ${session.user.lastName}` : "personne"}</p>
      <p data-testid="role">{session.role ?? "aucun"}</p>
      <p data-testid="api">{api ? "client" : "aucun client"}</p>
    </div>
  );
}

function renderSession(options: { config?: typeof apiConfig; fetchImpl?: typeof fetch; storage?: Storage | null }) {
  const storage = options.storage === undefined ? memoryStorage() : options.storage;
  const tokens = createTokenStore(storage);
  render(
    <SessionProvider config={options.config ?? apiConfig} tokens={tokens} fetchImpl={options.fetchImpl}>
      <Probe />
    </SessionProvider>,
  );
  return { tokens, storage };
}
const status = () => screen.getByTestId("status").textContent;

describe("mode mock", () => {
  it("session ouverte d'emblée avec un administrateur de démonstration, aucun client ni appel réseau", () => {
    const fetchImpl = vi.fn();
    renderSession({ config: mockConfig, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(status()).toBe("authenticated");
    expect(screen.getByTestId("role")).toHaveTextContent("ADMIN");
    expect(screen.getByTestId("api")).toHaveTextContent("aucun client");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("restauration de la session", () => {
  it("sans jeton mémorisé : anonyme, sans aucun appel réseau", async () => {
    const fetchImpl = vi.fn();
    renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(screen.getByTestId("api")).toHaveTextContent("client");
  });

  it("avec un jeton mémorisé : rafraîchit puis lit l'utilisateur courant", async () => {
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("/auth/refresh")) return json(200, { success: true, data: { accessToken: "acces" } });
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === "Bearer acces" ? json(200, { success: true, data: alice }) : json(401, { success: false, error: { code: "UNAUTHORIZED", message: "x" } });
    });
    renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch, storage: memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }) });
    expect(status()).toBe("loading");
    await waitFor(() => expect(status()).toBe("authenticated"));
    expect(screen.getByTestId("user")).toHaveTextContent("Alice Martin");
    expect(screen.getByTestId("role")).toHaveTextContent("RESPONSABLE");
  });

  it("jeton mémorisé refusé : anonyme et jeton effacé du stockage", async () => {
    const fetchImpl = vi.fn(async () => json(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Session expirée" } }));
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch, storage: memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-perime-0123456789" }) });
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("serveur injoignable au chargement : anonyme, jeton conservé pour un nouvel essai", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch, storage: memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }) });
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBe("refresh-valide-0123456789");
  });

  it("stockage bloqué : fonctionne, simplement sans mémoire entre deux chargements", async () => {
    const fetchImpl = vi.fn();
    renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch, storage: null });
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("connexion et déconnexion", () => {
  const loginResponse = () => json(200, { success: true, data: { accessToken: "acces", refreshToken: "refresh-nouveau-0123456789", expiresIn: "15m", user: alice } });

  it("connexion réussie : session ouverte, utilisateur et rôle exposés, jeton de rafraîchissement mémorisé", async () => {
    const fetchImpl = vi.fn(async () => loginResponse());
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    await act(async () => {
      await controls().login("alice@exemple.test", "Secret!2024");
    });
    expect(status()).toBe("authenticated");
    expect(screen.getByTestId("user")).toHaveTextContent("Alice Martin");
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBe("refresh-nouveau-0123456789");
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ email: "alice@exemple.test", password: "Secret!2024" });
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("identifiants refusés : l'erreur de l'API est transmise, la session reste fermée, aucun jeton conservé", async () => {
    const fetchImpl = vi.fn(async () => json(401, { success: false, error: { code: "INVALID_CREDENTIALS", message: "E-mail ou mot de passe incorrect" } }));
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    let error: unknown;
    await act(async () => {
      error = await controls().login("alice@exemple.test", "faux").catch((e: unknown) => e);
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "INVALID_CREDENTIALS", status: 401 });
    expect(status()).toBe("anonymous");
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("déconnexion : jetons effacés, session fermée, jeton révoqué côté serveur", async () => {
    const fetchImpl = vi.fn(async (url: string) => (url.endsWith("/auth/login") ? loginResponse() : json(200, { success: true, data: { loggedOut: true } })));
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    await act(async () => {
      await controls().login("alice@exemple.test", "Secret!2024");
    });
    await act(async () => {
      await controls().logout();
    });
    expect(status()).toBe("anonymous");
    expect(screen.getByTestId("user")).toHaveTextContent("personne");
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    const logoutCall = fetchImpl.mock.calls.find(([url]) => String(url).endsWith("/auth/logout")) as unknown as [string, RequestInit];
    expect(JSON.parse(String(logoutCall[1].body))).toEqual({ refreshToken: "refresh-nouveau-0123456789" });
  });

  it("déconnexion alors que le serveur est injoignable : la session locale est quand même fermée", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/login")) return loginResponse();
      throw new TypeError("Failed to fetch");
    });
    const { storage } = renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    await act(async () => {
      await controls().login("alice@exemple.test", "Secret!2024");
    });
    await act(async () => {
      await controls().logout();
    });
    expect(status()).toBe("anonymous");
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("session expirée en cours d'utilisation : retour à l'état anonyme", async () => {
    let phase: "login" | "expired" = "login";
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/login")) return loginResponse();
      if (url.endsWith("/auth/refresh")) return json(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Session révoquée" } });
      return phase === "expired" ? json(401, { success: false, error: { code: "UNAUTHORIZED", message: "x" } }) : json(200, { success: true, data: alice });
    });
    renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    await act(async () => {
      await controls().login("alice@exemple.test", "Secret!2024");
    });
    phase = "expired";
    await act(async () => {
      await controls().reloadUser().catch(() => undefined);
    });
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(screen.getByTestId("user")).toHaveTextContent("personne");
  });

  it("reloadUser met à jour le profil affiché", async () => {
    let current = alice;
    const fetchImpl = vi.fn(async (url: string) => (url.endsWith("/auth/login") ? loginResponse() : json(200, { success: true, data: current })));
    renderSession({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await waitFor(() => expect(status()).toBe("anonymous"));
    await act(async () => {
      await controls().login("alice@exemple.test", "Secret!2024");
    });
    current = { ...alice, firstName: "Alicia", role: "ADMIN" };
    await act(async () => {
      await controls().reloadUser();
    });
    expect(screen.getByTestId("user")).toHaveTextContent("Alicia Martin");
    expect(screen.getByTestId("role")).toHaveTextContent("ADMIN");
  });
});

describe("garde-fous", () => {
  it("useSession hors fournisseur lève une erreur explicite", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow(/SessionProvider/);
    spy.mockRestore();
  });

  it("un bouton de connexion peut s'appuyer sur la promesse du fournisseur (intégration minimale)", async () => {
    const fetchImpl = vi.fn(async () => json(200, { success: true, data: { accessToken: "a", refreshToken: "refresh-nouveau-0123456789", user: alice } }));
    const tokens = createTokenStore(memoryStorage());
    function Login() {
      const { login, status: s } = useSession();
      return (
        <button type="button" onClick={() => void login("alice@exemple.test", "Secret!2024")}>
          Se connecter ({s})
        </button>
      );
    }
    render(
      <SessionProvider config={apiConfig} tokens={tokens} fetchImpl={fetchImpl as unknown as typeof fetch}>
        <Login />
      </SessionProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: /anonymous/ }));
    expect(await screen.findByRole("button", { name: /authenticated/ })).toBeInTheDocument();
  });
});
