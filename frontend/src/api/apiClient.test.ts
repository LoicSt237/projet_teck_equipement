import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "./apiClient";
import { ApiError, NetworkError } from "./http";
import { createTokenStore, REFRESH_TOKEN_KEY } from "./tokens";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ok = (data: unknown) => json(200, { success: true, data });
const unauthorized = () => json(401, { success: false, error: { code: "UNAUTHORIZED", message: "Authentification requise" } });
const refusedRefresh = () => json(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Session expirée ou révoquée" } });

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

/** Faux serveur : /auth/refresh délivre « nouveau », les autres routes n'acceptent que « nouveau ». */
function fakeServer(options: { refresh?: () => Response | Promise<Response> } = {}) {
  const log: Array<{ url: string; auth: string | null }> = [];
  const impl = vi.fn(async (url: string, init: RequestInit) => {
    const auth = (init.headers as Record<string, string>).Authorization ?? null;
    log.push({ url, auth });
    if (url.endsWith("/auth/refresh")) return options.refresh ? options.refresh() : ok({ accessToken: "nouveau", expiresIn: "15m" });
    return auth === "Bearer nouveau" ? ok({ route: url }) : unauthorized();
  });
  return { impl: impl as unknown as typeof fetch, log, refreshCalls: () => log.filter((l) => l.url.endsWith("/auth/refresh")).length };
}

function setup(options: Parameters<typeof fakeServer>[0] = {}, storage: Storage | null = memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" })) {
  const server = fakeServer(options);
  const tokens = createTokenStore(storage);
  tokens.setAccessToken("expire");
  const onSessionExpired = vi.fn();
  const api = createApiClient({ baseUrl: "http://api.test", tokens, onSessionExpired, fetchImpl: server.impl });
  return { api, server, tokens, onSessionExpired, storage };
}

describe("rafraîchissement du jeton d'accès", () => {
  it("jeton expiré : la requête est rejouée avec le nouveau jeton, sans que l'appelant ne voie d'erreur", async () => {
    const { api, server, tokens } = setup();
    const result = await api.get("/equipments");
    expect(result.data).toEqual({ route: "http://api.test/equipments" });
    expect(server.refreshCalls()).toBe(1);
    expect(server.log.map((l) => l.auth)).toEqual(["Bearer expire", null, "Bearer nouveau"]);
    expect(tokens.getAccessToken()).toBe("nouveau");
  });

  it("le rafraîchissement envoie le jeton de rafraîchissement, sans jeton d'accès", async () => {
    const { api, server } = setup();
    await api.get("/equipments");
    const refreshCall = server.impl as unknown as ReturnType<typeof vi.fn>;
    const [, init] = refreshCall.mock.calls.find(([url]) => String(url).endsWith("/auth/refresh")) as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ refreshToken: "refresh-valide-0123456789" });
  });

  it("trois requêtes simultanées en 401 : un seul appel de rafraîchissement, les trois sont rejouées", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { api, server } = setup({ refresh: async () => (await gate, ok({ accessToken: "nouveau", expiresIn: "15m" })) });
    const pending = Promise.all([api.get("/a"), api.get("/b"), api.get("/c")]);
    await vi.waitFor(() => expect(server.log.filter((l) => l.auth === "Bearer expire")).toHaveLength(3));
    release();
    const results = await pending;
    expect(results.map((r) => (r.data as { route: string }).route)).toEqual(["http://api.test/a", "http://api.test/b", "http://api.test/c"]);
    expect(server.refreshCalls()).toBe(1);
  });

  it("une requête partie avec l'ancien jeton dont le 401 arrive APRÈS le rafraîchissement est rejouée sans rafraîchir de nouveau", async () => {
    let releaseLate!: () => void;
    const lateGate = new Promise<void>((resolve) => (releaseLate = resolve));
    const log: Array<{ url: string; auth: string | null }> = [];
    const impl = vi.fn(async (url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).Authorization ?? null;
      log.push({ url, auth });
      if (url.endsWith("/auth/refresh")) return ok({ accessToken: "nouveau" });
      if (auth === "Bearer nouveau") return ok({ route: url });
      if (url.endsWith("/tardive")) await lateGate; // la réponse 401 de cette requête n'arrive qu'après le rafraîchissement
      return unauthorized();
    });
    const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
    tokens.setAccessToken("expire");
    const api = createApiClient({ baseUrl: "http://api.test", tokens, fetchImpl: impl as unknown as typeof fetch });

    const late = api.get("/tardive");
    await api.get("/rapide"); // 401 puis un seul rafraîchissement, jeton « nouveau » en mémoire
    releaseLate();
    await expect(late).resolves.toBeTruthy();
    expect(log.filter((l) => l.url.endsWith("/auth/refresh"))).toHaveLength(1);
    expect(log.filter((l) => l.url.endsWith("/tardive")).map((l) => l.auth)).toEqual(["Bearer expire", "Bearer nouveau"]);
  });

  it("rafraîchissement refusé : session fermée (jetons effacés), rappel unique, erreur 401 transmise", async () => {
    const { api, tokens, onSessionExpired, storage } = setup({ refresh: refusedRefresh });
    const results = await Promise.allSettled([api.get("/a"), api.get("/b")]);
    for (const r of results) {
      expect(r.status).toBe("rejected");
      expect((r as PromiseRejectedResult).reason).toMatchObject({ status: 401, code: "INVALID_REFRESH_TOKEN" });
    }
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(tokens.getAccessToken()).toBeNull();
    expect(tokens.getRefreshToken()).toBeNull();
    expect(storage?.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("après un échec, un nouveau rafraîchissement est possible (pas de promesse bloquée)", async () => {
    let attempt = 0;
    const { api, server, tokens } = setup({ refresh: () => (attempt++ === 0 ? refusedRefresh() : ok({ accessToken: "nouveau", expiresIn: "15m" })) });
    await expect(api.get("/a")).rejects.toBeInstanceOf(ApiError);
    tokens.setSession({ accessToken: "expire", refreshToken: "refresh-valide-0123456789" });
    await expect(api.get("/b")).resolves.toBeTruthy();
    expect(server.refreshCalls()).toBe(2);
  });

  it("panne réseau pendant le rafraîchissement : jetons conservés, pas de déconnexion", async () => {
    const { api, tokens, onSessionExpired } = setup({ refresh: () => Promise.reject(new TypeError("Failed to fetch")) });
    await expect(api.get("/a")).rejects.toBeInstanceOf(NetworkError);
    expect(tokens.getRefreshToken()).toBe("refresh-valide-0123456789");
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("la requête rejouée qui échoue encore en 401 ne boucle pas", async () => {
    const impl = vi.fn(async (url: string) => (url.endsWith("/auth/refresh") ? ok({ accessToken: "nouveau" }) : unauthorized()));
    const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
    const api = createApiClient({ baseUrl: "http://api.test", tokens, fetchImpl: impl as unknown as typeof fetch });
    await expect(api.get("/toujours-refuse")).rejects.toMatchObject({ status: 401 });
    expect(impl.mock.calls.map(([u]) => u)).toEqual(["http://api.test/toujours-refuse", "http://api.test/auth/refresh", "http://api.test/toujours-refuse"]);
  });

  it("sans jeton de rafraîchissement : l'erreur 401 est transmise telle quelle, aucun appel de rafraîchissement", async () => {
    const { api, server, onSessionExpired } = setup({}, memoryStorage());
    await expect(api.get("/equipments")).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    expect(server.refreshCalls()).toBe(0);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("route publique (connexion) en 401 : pas de rafraîchissement, l'erreur reste celle de la connexion", async () => {
    const impl = vi.fn(async () => json(401, { success: false, error: { code: "INVALID_CREDENTIALS", message: "E-mail ou mot de passe incorrect" } }));
    const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
    const api = createApiClient({ baseUrl: "http://api.test", tokens, fetchImpl: impl as unknown as typeof fetch });
    await expect(api.post("/auth/login", { email: "a@b.c", password: "x" }, { auth: false })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(impl).toHaveBeenCalledTimes(1);
  });

  it("une erreur autre que 401 (409, 403, 500) n'entraîne aucun rafraîchissement", async () => {
    for (const status of [403, 409, 500]) {
      const impl = vi.fn(async () => json(status, { success: false, error: { code: "X", message: "m" } }));
      const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
      const api = createApiClient({ baseUrl: "http://api.test", tokens, fetchImpl: impl as unknown as typeof fetch });
      await expect(api.delete("/equipments/1")).rejects.toMatchObject({ status });
      expect(impl).toHaveBeenCalledTimes(1);
    }
  });
});

describe("mémorisation des jetons", () => {
  it("le jeton de rafraîchissement survit au rechargement, pas le jeton d'accès", () => {
    const storage = memoryStorage();
    const first = createTokenStore(storage);
    first.setSession({ accessToken: "acces", refreshToken: "refresh-0123456789" });
    const reloaded = createTokenStore(storage);
    expect(reloaded.getRefreshToken()).toBe("refresh-0123456789");
    expect(reloaded.getAccessToken()).toBeNull();
  });

  it("clear efface tout, y compris le stockage", () => {
    const storage = memoryStorage();
    const store = createTokenStore(storage);
    store.setSession({ accessToken: "acces", refreshToken: "refresh-0123456789" });
    store.clear();
    expect(store.getRefreshToken()).toBeNull();
    expect(storage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it("stockage bloqué (lecture et écriture qui lèvent) : la session fonctionne en mémoire", () => {
    const blocked = {
      getItem: () => {
        throw new DOMException("bloqué", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("bloqué", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("bloqué", "SecurityError");
      },
    } as unknown as Storage;
    const store = createTokenStore(blocked);
    expect(store.getRefreshToken()).toBeNull();
    store.setSession({ accessToken: "acces", refreshToken: "refresh-0123456789" });
    expect(store.getRefreshToken()).toBe("refresh-0123456789");
    expect(store.getAccessToken()).toBe("acces");
    expect(() => store.clear()).not.toThrow();
    expect(store.getRefreshToken()).toBeNull();
  });

  it("sans stockage du tout (null) : mémoire seulement", () => {
    const store = createTokenStore(null);
    store.setSession({ accessToken: "a", refreshToken: "r".repeat(12) });
    expect(store.getRefreshToken()).toBe("r".repeat(12));
  });
});

describe("téléchargement avec jeton expiré", () => {
  it("un 401 pendant un téléchargement rafraîchit le jeton puis relance le téléchargement", async () => {
    const log: Array<{ url: string; auth: string | null }> = [];
    const impl = vi.fn(async (url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).Authorization ?? null;
      log.push({ url, auth });
      if (url.endsWith("/auth/refresh")) return ok({ accessToken: "nouveau" });
      return auth === "Bearer nouveau" ? new Response("a;b\n", { status: 200, headers: { "Content-Disposition": 'attachment; filename="export.csv"' } }) : unauthorized();
    });
    const tokens = createTokenStore(memoryStorage({ [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
    tokens.setAccessToken("expire");
    const api = createApiClient({ baseUrl: "http://api.test", tokens, fetchImpl: impl as unknown as typeof fetch });
    const file = await api.download("/equipments/export");
    expect(file.filename).toBe("export.csv");
    expect(log.map((l) => l.auth)).toEqual(["Bearer expire", null, "Bearer nouveau"]);
  });
});
