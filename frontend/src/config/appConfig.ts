/**
 * Configuration de l'application, lue une seule fois au démarrage depuis les variables Vite.
 *
 * - `VITE_API_MODE` : `mock` (par défaut : données fictives, aucun appel réseau) ou `api` (API réelle).
 * - `VITE_API_URL`  : adresse de l'API, obligatoire en mode `api` (sans barre finale).
 *
 * Une configuration incohérente produit une erreur lisible (`error`) que l'application affiche au lieu d'appeler une
 * adresse inventée ou de basculer silencieusement sur les données fictives.
 */
export type ApiMode = "mock" | "api";

export interface AppConfig {
  mode: ApiMode;
  /** Adresse de base de l'API sans barre finale ; `null` en mode `mock`. */
  apiUrl: string | null;
  /** Message de configuration invalide, ou `null`. */
  error: string | null;
}

type Env = Readonly<Record<string, string | boolean | undefined>>;

const text = (value: string | boolean | undefined): string => (typeof value === "string" ? value.trim() : "");

export function readConfig(env: Env): AppConfig {
  const rawMode = text(env.VITE_API_MODE).toLowerCase();
  if (rawMode !== "" && rawMode !== "mock" && rawMode !== "api") {
    return { mode: "mock", apiUrl: null, error: `VITE_API_MODE vaut « ${rawMode} » : valeurs acceptées « mock » ou « api ».` };
  }
  if (rawMode !== "api") return { mode: "mock", apiUrl: null, error: null };

  const rawUrl = text(env.VITE_API_URL);
  if (rawUrl === "") {
    return { mode: "api", apiUrl: null, error: "VITE_API_MODE=api exige VITE_API_URL (par exemple http://localhost:3000)." };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { mode: "api", apiUrl: null, error: `VITE_API_URL n'est pas une adresse valide : « ${rawUrl} ».` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { mode: "api", apiUrl: null, error: "VITE_API_URL doit commencer par http:// ou https://." };
  }
  return { mode: "api", apiUrl: rawUrl.replace(/\/+$/, ""), error: null };
}

/** Configuration de l'exécution courante (variables injectées par Vite au build). */
export const appConfig: AppConfig = readConfig(import.meta.env);

export const isApiMode = (config: AppConfig = appConfig): boolean => config.mode === "api" && config.error === null;
