import { ApiError, NetworkError, createHttpClient, withVerbs, type ApiResponse, type DownloadResult, type HttpClient, type RequestOptions } from "./http";
import type { TokenStore } from "./tokens";

export interface ApiClientOptions {
  baseUrl: string;
  tokens: TokenStore;
  /** Appelé une seule fois quand la session ne peut plus être renouvelée (jeton de rafraîchissement refusé). */
  onSessionExpired?: () => void;
  fetchImpl?: typeof fetch;
}

/**
 * Client authentifié : sur une réponse 401 à une requête qui portait un jeton, tente UNE fois de rafraîchir le jeton
 * d'accès, puis rejoue la requête. Plusieurs requêtes qui échouent en même temps partagent le même rafraîchissement.
 * Si le rafraîchissement est refusé, la session est fermée (jetons effacés, `onSessionExpired`) ; s'il échoue par
 * panne réseau, les jetons sont conservés pour qu'un nouvel essai reste possible.
 */
export function createApiClient({ baseUrl, tokens, onSessionExpired, fetchImpl }: ApiClientOptions): HttpClient {
  const base = createHttpClient({ baseUrl, getAccessToken: () => tokens.getAccessToken(), fetchImpl });
  let refreshing: Promise<void> | null = null;

  /** Renouvelle le jeton d'accès ; une seule requête réseau à la fois, partagée par tous les appelants. */
  function refreshAccessToken(): Promise<void> {
    refreshing ??= (async () => {
      const refreshToken = tokens.getRefreshToken();
      if (!refreshToken) throw new ApiError("NO_SESSION", 401, "Session expirée. Reconnectez-vous.");
      try {
        const { data } = await base.post<{ accessToken: string }>("/auth/refresh", { refreshToken }, { auth: false });
        tokens.setAccessToken(data.accessToken);
      } catch (error) {
        if (error instanceof NetworkError) throw error;
        tokens.clear();
        onSessionExpired?.();
        throw error instanceof ApiError ? error : new ApiError("NO_SESSION", 401, "Session expirée. Reconnectez-vous.");
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /** Exécute `run`, et sur un 401 d'une requête authentifiée rafraîchit le jeton puis la rejoue une seule fois. */
  async function withRefresh<R>(auth: boolean | undefined, run: () => Promise<R>): Promise<R> {
    const tokenUsed = auth === false ? null : tokens.getAccessToken();
    try {
      return await run();
    } catch (error) {
      const expired = error instanceof ApiError && error.status === 401 && auth !== false && tokens.getRefreshToken() !== null;
      if (!expired) throw error;
      // Un autre appel a déjà renouvelé le jeton pendant que celui-ci était en vol : on rejoue sans rafraîchir de nouveau.
      if (tokens.getAccessToken() === tokenUsed) await refreshAccessToken();
      return run();
    }
  }

  const request = <T>(method: string, path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> =>
    withRefresh(options.auth, () => base.request<T>(method, path, options));
  const download = (path: string, options: Omit<RequestOptions, "body"> = {}): Promise<DownloadResult> => withRefresh(options.auth, () => base.download(path, options));

  return withVerbs(request, download);
}
