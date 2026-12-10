/**
 * Jetons de la session. Le jeton d'accès (15 min) ne vit qu'en mémoire ; le jeton de rafraîchissement (30 jours) est
 * mémorisé dans le navigateur pour survivre à un rechargement de page. Compromis assumé (voir design D4) : un script
 * injecté pourrait lire `localStorage` ; des cookies `HttpOnly` sont à étudier au déploiement.
 * Tout accès au stockage est protégé : en navigation privée ou stockage bloqué, la session vit en mémoire seulement.
 */
export const REFRESH_TOKEN_KEY = "equipcore.refreshToken";

export interface TokenStore {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  setAccessToken(token: string): void;
  /** `persist: false` (case « Rester connecté » décochée) : le jeton de rafraîchissement reste en mémoire et disparaît au rechargement. */
  setSession(tokens: { accessToken: string; refreshToken: string }, options?: { persist?: boolean }): void;
  clear(): void;
}

function safeStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function createTokenStore(storage: Storage | null = safeStorage()): TokenStore {
  let accessToken: string | null = null;
  // Copie en mémoire : le jeton reste disponible même si l'écriture dans le stockage échoue.
  let refreshToken: string | null = null;
  try {
    refreshToken = storage?.getItem(REFRESH_TOKEN_KEY) ?? null;
  } catch {
    refreshToken = null;
  }

  const persist = (value: string | null) => {
    try {
      if (value === null) storage?.removeItem(REFRESH_TOKEN_KEY);
      else storage?.setItem(REFRESH_TOKEN_KEY, value);
    } catch {
      /* stockage plein ou bloqué : la session reste en mémoire */
    }
  };

  return {
    getAccessToken: () => accessToken,
    getRefreshToken: () => refreshToken,
    setAccessToken(token) {
      accessToken = token;
    },
    setSession(tokens, options) {
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      persist(options?.persist === false ? null : tokens.refreshToken);
    },
    clear() {
      accessToken = null;
      refreshToken = null;
      persist(null);
    },
  };
}
