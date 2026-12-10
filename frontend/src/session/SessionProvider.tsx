import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createApiClient } from "../api/apiClient";
import type { HttpClient } from "../api/http";
import { createTokenStore, type TokenStore } from "../api/tokens";
import { appConfig, isApiMode, type AppConfig } from "../config/appConfig";
import { mockDb } from "../data/mock";
import type { Role, User } from "../data/types";
import { unregisterServiceWorkers } from "../pwa/serviceWorker";

export type SessionStatus = "loading" | "anonymous" | "authenticated";

export interface SessionValue {
  status: SessionStatus;
  user: User | null;
  role: Role | null;
  /** Ouvre la session ; lève l'`ApiError` de l'API (identifiants refusés, validation, limitation de débit). */
  login(email: string, password: string, options?: { remember?: boolean }): Promise<User>;
  /** Ferme la session localement dans tous les cas, et révoque le jeton côté serveur si possible. */
  logout(): Promise<void>;
  /** Jeton de rafraîchissement de la session en cours (conservé lors d'un changement de mot de passe) ; null en mode mock. */
  currentRefreshToken(): string | null;
  /** Relit l'utilisateur courant (après une modification de son profil ou de son rôle). */
  reloadUser(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);
const ApiContext = createContext<HttpClient | null>(null);

interface LoginPayload {
  accessToken: string;
  refreshToken: string;
  user: User;
}

/** Utilisateur de démonstration du mode `mock` : un administrateur, pour que tous les écrans restent accessibles. */
const mockUser = (): User => mockDb.users.find((u) => u.role === "ADMIN") ?? mockDb.users[0];

export interface SessionProviderProps {
  children: ReactNode;
  /** Injectables pour les tests. */
  config?: AppConfig;
  tokens?: TokenStore;
  fetchImpl?: typeof fetch;
}

export function SessionProvider({ children, config = appConfig, tokens: injectedTokens, fetchImpl }: SessionProviderProps) {
  const apiMode = isApiMode(config);
  const [tokens] = useState<TokenStore | null>(() => (apiMode ? (injectedTokens ?? createTokenStore()) : null));
  // Un jeton mémorisé suffit à tenter la restauration ; sans lui, l'utilisateur est anonyme dès le premier rendu.
  const [status, setStatus] = useState<SessionStatus>(() => (!apiMode ? "authenticated" : tokens?.getRefreshToken() ? "loading" : "anonymous"));
  const [user, setUser] = useState<User | null>(() => (apiMode ? null : mockUser()));

  // Rappel stable (les setters le sont) : le client prévient la session quand le rafraîchissement est refusé.
  const handleExpired = useCallback(() => {
    setUser(null);
    setStatus("anonymous");
  }, []);
  const api = useMemo(
    () => (apiMode && tokens && config.apiUrl ? createApiClient({ baseUrl: config.apiUrl, tokens, onSessionExpired: handleExpired, fetchImpl }) : null),
    [apiMode, tokens, config.apiUrl, handleExpired, fetchImpl],
  );

  // Restauration au chargement : un jeton de rafraîchissement mémorisé suffit à retrouver la session.
  useEffect(() => {
    if (!api || !tokens?.getRefreshToken()) return;
    let cancelled = false;
    api
      .get<User>("/users/me")
      .then(({ data }) => {
        if (cancelled) return;
        setUser(data);
        setStatus("authenticated");
      })
      .catch(() => {
        if (cancelled) return;
        // Jeton refusé : le client a déjà effacé la session. Panne réseau : le jeton est conservé (un rechargement réessaie).
        setUser(null);
        setStatus("anonymous");
      });
    return () => {
      cancelled = true;
    };
  }, [api, tokens]);

  const login = useCallback(
    async (email: string, password: string, options?: { remember?: boolean }) => {
      if (!api || !tokens) return mockUser();
      const { data } = await api.post<LoginPayload>("/auth/login", { email, password }, { auth: false });
      tokens.setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken }, { persist: options?.remember ?? true });
      setUser(data.user);
      setStatus("authenticated");
      return data.user;
    },
    [api, tokens],
  );

  const logout = useCallback(async () => {
    // Aucune donnée de la session ne doit subsister dans un cache du navigateur géré par l'application.
    void unregisterServiceWorkers();
    if (!api || !tokens) return;
    const refreshToken = tokens.getRefreshToken();
    tokens.clear();
    setUser(null);
    setStatus("anonymous");
    if (refreshToken) {
      // Révocation côté serveur : si elle échoue (réseau), la session locale est déjà fermée.
      await api.post("/auth/logout", { refreshToken }, { auth: false }).catch(() => undefined);
    }
  }, [api, tokens]);

  const reloadUser = useCallback(async () => {
    if (!api) return;
    const { data } = await api.get<User>("/users/me");
    setUser(data);
  }, [api]);

  const value = useMemo<SessionValue>(
    () => ({ status, user, role: user?.role ?? null, login, logout, reloadUser, currentRefreshToken: () => tokens?.getRefreshToken() ?? null }),
    [status, user, login, logout, reloadUser, tokens],
  );

  return (
    <ApiContext.Provider value={api}>
      <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
    </ApiContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession doit être utilisé dans un SessionProvider");
  return value;
}

/** Client de l'API, ou `null` en mode `mock` (les hooks de ressources choisissent alors les données fictives). */
export function useApi(): HttpClient | null {
  return useContext(ApiContext);
}

/** Comme `useSession`, mais renvoie `null` hors fournisseur (écrans rendus seuls dans les tests, mode `mock` sans session). */
export function useOptionalSession(): SessionValue | null {
  return useContext(SessionContext);
}
