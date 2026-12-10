/**
 * Client HTTP unique vers l'API. Toute requête passe ici : ajout du jeton d'accès, lecture de l'enveloppe
 * `{ success, data, meta }` du backend, et conversion des échecs en deux erreurs distinctes :
 *  - `ApiError` : le serveur a répondu par une erreur (code stable, statut HTTP, message, détails par champ) ;
 *  - `NetworkError` : le serveur n'a pas répondu (panne réseau, CORS, serveur arrêté).
 * Une requête annulée (`AbortSignal`) laisse remonter l'`AbortError` du navigateur, que les appelants ignorent.
 */

export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;
  constructor(code: string, status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  /** Erreurs de validation par champ (`details: [{ field, message }]`), vide pour toute autre erreur. */
  get fieldIssues(): FieldIssue[] {
    if (!Array.isArray(this.details)) return [];
    return this.details.filter(
      (d): d is FieldIssue => typeof d === "object" && d !== null && typeof (d as FieldIssue).field === "string" && typeof (d as FieldIssue).message === "string",
    );
  }
}

export class NetworkError extends Error {
  constructor(message = "Le serveur est injoignable. Vérifiez votre connexion puis réessayez.") {
    super(message);
    this.name = "NetworkError";
  }
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  data: T;
  meta?: PageMeta;
}

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
  /** Faux pour les routes publiques (connexion, inscription, rafraîchissement) : aucun jeton n'est envoyé. */
  auth?: boolean;
}

export interface HttpClientOptions {
  baseUrl: string;
  /** Jeton d'accès courant, ou null quand personne n'est connecté. */
  getAccessToken: () => string | null;
  /** Injectable pour les tests ; `fetch` par défaut. */
  fetchImpl?: typeof fetch;
}

/** Fichier reçu (export) : contenu, nom proposé par le serveur et nombre de lignes si indiqué. */
export interface DownloadResult {
  blob: Blob;
  filename: string | null;
  count: number | null;
}

export interface HttpClient {
  request<T>(method: string, path: string, options?: RequestOptions): Promise<ApiResponse<T>>;
  /** Télécharge un fichier (réponse non JSON). Les erreurs de l'API restent des `ApiError`. */
  download(path: string, options?: Omit<RequestOptions, "body">): Promise<DownloadResult>;
  get<T>(path: string, options?: Omit<RequestOptions, "body">): Promise<ApiResponse<T>>;
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">): Promise<ApiResponse<T>>;
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">): Promise<ApiResponse<T>>;
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">): Promise<ApiResponse<T>>;
  delete<T>(path: string, options?: Omit<RequestOptions, "body">): Promise<ApiResponse<T>>;
}

/** Valeurs vides, nulles ou indéfinies ne sont jamais envoyées : « ?search= » n'a aucun sens pour l'API. */
export function buildQueryString(query: Record<string, QueryValue> | undefined): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/** Ajoute les raccourcis `get/post/patch/put/delete` à une fonction `request` (partagé avec le client qui rafraîchit le jeton). */
export function withVerbs(request: HttpClient["request"], download: HttpClient["download"]): HttpClient {
  return {
    request,
    download,
    get: (path, options) => request("GET", path, options),
    post: (path, body, options) => request("POST", path, { ...options, body }),
    patch: (path, body, options) => request("PATCH", path, { ...options, body }),
    put: (path, body, options) => request("PUT", path, { ...options, body }),
    delete: (path, options) => request("DELETE", path, options),
  };
}

type ErrorBody = { success?: boolean; error?: { code?: string; message?: string; details?: unknown } };

/** Convertit une réponse d'erreur en `ApiError` (corps JSON de l'API, ou erreur générique si le corps est illisible). */
async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = ((await response.json()) ?? {}) as ErrorBody;
    return new ApiError(body.error?.code ?? "UNKNOWN_ERROR", response.status, body.error?.message ?? "Une erreur est survenue.", body.error?.details);
  } catch (error) {
    if (isAbort(error)) throw error;
    return new ApiError("INVALID_RESPONSE", response.status, "Le serveur a répondu par une erreur inattendue.");
  }
}

export function createHttpClient({ baseUrl, getAccessToken, fetchImpl }: HttpClientOptions): HttpClient {
  /** Envoie la requête ; panne réseau → `NetworkError`, annulation → `AbortError` inchangée. */
  async function send(method: string, path: string, options: RequestOptions, accept: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: accept };
    // Un formulaire multipart (envoi de fichier) fixe lui-même son en-tête et sa limite : on ne force rien.
    const multipart = options.body instanceof FormData;
    if (options.body !== undefined && !multipart) headers["Content-Type"] = "application/json";
    const token = options.auth === false ? null : getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await (fetchImpl ?? fetch)(`${baseUrl}${path}${buildQueryString(options.query)}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : multipart ? (options.body as FormData) : JSON.stringify(options.body),
        signal: options.signal,
      });
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new NetworkError();
    }
  }

  async function download(path: string, options: Omit<RequestOptions, "body"> = {}): Promise<DownloadResult> {
    const response = await send("GET", path, options, "*/*");
    if (!response.ok) throw await toApiError(response);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const count = Number(response.headers.get("X-Total-Count"));
    return {
      blob: await response.blob(),
      filename: /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? null,
      count: response.headers.get("X-Total-Count") === null || Number.isNaN(count) ? null : count,
    };
  }

  async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const response = await send(method, path, options, "application/json");

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      if (isAbort(error)) throw error;
      // Corps absent ou non JSON (proxy, page d'erreur d'hébergeur) : on ne le présente pas comme une réponse de l'API.
      throw new ApiError("INVALID_RESPONSE", response.status, response.ok ? "Réponse inattendue du serveur." : "Le serveur a répondu par une erreur inattendue.");
    }

    const body = (payload ?? {}) as { success?: boolean; data?: T; meta?: PageMeta; error?: { code?: string; message?: string; details?: unknown } };
    if (!response.ok || body.success === false) {
      throw new ApiError(body.error?.code ?? "UNKNOWN_ERROR", response.status, body.error?.message ?? "Une erreur est survenue.", body.error?.details);
    }
    return { data: body.data as T, meta: body.meta };
  }

  return withVerbs(request, download);
}
