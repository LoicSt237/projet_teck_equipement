import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { vi } from "vitest";
import { createTokenStore, REFRESH_TOKEN_KEY } from "../api/tokens";
import { ToastProvider } from "../components/ui/Toast";
import { readConfig } from "../config/appConfig";
import { MockDataProvider } from "../data/providers";
import { mockDb } from "../data/mock";
import type { Role, User } from "../data/types";
import { SessionProvider } from "../session/SessionProvider";
import { ThemeProvider } from "../theme/ThemeProvider";

/**
 * Banc d'essai du mode `api` : un faux serveur qui répond aux appels de session, enregistre toutes les requêtes et laisse
 * chaque test déclarer les routes qu'il veut. Aucun appel réseau réel.
 */
export const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
export const okJson = (data: unknown, meta?: unknown) => json(200, { success: true, data, ...(meta ? { meta } : {}) });
export const created = (data: unknown) => json(201, { success: true, data });
export const apiError = (status: number, code: string, message: string, details?: unknown) => json(status, { success: false, error: { code, message, ...(details ? { details } : {}) } });
export const pageMeta = (page: number, limit: number, total: number) => ({ page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });

export interface RecordedRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export type Handler = (request: RecordedRequest) => Response | Promise<Response> | undefined;

export function memoryStorage(initial: Record<string, string> = {}): Storage {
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

export function sessionUser(role: Role): User {
  return { ...mockDb.users[0], id: `u-${role.toLowerCase()}`, role, firstName: "Awa", lastName: "Diallo", email: `${role.toLowerCase()}@demo.local` };
}

export interface ApiHarnessOptions {
  /** Visiteur sans session (aucun jeton mémorisé) : pages publiques. */
  anonymous?: boolean;
  /** Routes du test, essayées dans l'ordre ; la première qui répond gagne. */
  handlers?: Handler[];
  role?: Role;
  /** Adresse d'ouverture, ou adresse + état de navigation (arrivée depuis une autre page). */
  path?: string | { pathname: string; search?: string; state?: unknown };
  /** Routes additionnelles rendues à côté de l'écran testé (pages de destination d'une navigation). */
  extraRoutes?: ReactElement;
  /** Chemin de la route de l'écran testé (par défaut « * »). */
  routePath?: string;
}

function Where() {
  const location = useLocation();
  return (
    <p data-testid="where" hidden>
      {location.pathname + location.search}
    </p>
  );
}

export function renderApi(ui: ReactElement, options: ApiHarnessOptions = {}) {
  const { handlers = [], role = "ADMIN", path = "/", extraRoutes, routePath = "*", anonymous = false } = options;
  const requests: RecordedRequest[] = [];
  const me = sessionUser(role);

  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    const request: RecordedRequest = {
      method: String(init.method ?? "GET"),
      path: parsed.pathname,
      query: parsed.searchParams,
      // Formulaire multipart : champs texte tels quels, fichier réduit à son nom et sa taille.
      body:
        init.body instanceof FormData
          ? Object.fromEntries([...init.body.entries()].map(([key, value]) => [key, typeof value === "string" ? value : { file: value.name, size: value.size }]))
          : init.body
            ? JSON.parse(String(init.body))
            : undefined,
    };
    if (request.path === "/auth/refresh") return okJson({ accessToken: "acces" });
    if (request.path === "/users/me") return okJson(me);
    requests.push(request);
    for (const handler of handlers) {
      const response = await handler(request);
      if (response) return response;
    }
    return apiError(404, "ROUTE_NOT_FOUND", `Route non simulée : ${request.method} ${request.path}`);
  }) as unknown as typeof fetch;

  const tokens = createTokenStore(memoryStorage(anonymous ? {} : { [REFRESH_TOKEN_KEY]: "refresh-valide-0123456789" }));
  const utils = render(
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider config={apiConfig} tokens={tokens} fetchImpl={fetchImpl}>
          <MockDataProvider delayMs={0}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path={routePath} element={ui} />
                {extraRoutes}
              </Routes>
              <Where />
            </MemoryRouter>
          </MockDataProvider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return { ...utils, requests, fetchImpl, me };
}

/** Requêtes envoyées à un chemin donné (hors session). */
export const requestsTo = (requests: RecordedRequest[], method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);
export const lastQuery = (requests: RecordedRequest[], path: string): URLSearchParams | undefined => requests.filter((r) => r.method === "GET" && r.path === path).at(-1)?.query;

/** Routeur de réponses simple : « GET /chemin » → réponse (ou fonction). */
export function routes(table: Record<string, Response | ((r: RecordedRequest) => Response | Promise<Response>)>): Handler {
  return (request) => {
    const entry = table[`${request.method} ${request.path}`];
    if (entry === undefined) return undefined;
    return typeof entry === "function" ? entry(request) : entry.clone();
  };
}
