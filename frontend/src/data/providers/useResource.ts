import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, NetworkError, type HttpClient } from "../../api/http";
import { ScreenForbiddenError } from "../../session/errors";
import { useApi } from "../../session/SessionProvider";
import type { MockDb } from "../types";
import { useMockData } from "./MockDataContext";
import { usePreviewState, type PreviewState } from "./preview";

/** Forme commune des erreurs d'écran : celles de l'API (`ApiError`), du réseau et des données fictives. */
export interface ResourceError {
  code: string;
  status: number;
  message: string;
}

/** Erreur simulée, au format des erreurs de l'API (code stable + statut HTTP). */
export class MockApiError extends Error implements ResourceError {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "MockApiError";
    this.code = code;
    this.status = status;
  }
}

export type ResourceStatus = "loading" | "error" | "empty" | "ready";

export interface Resource<T> {
  status: ResourceStatus;
  /** Présent quand le statut est « ready » ou « empty » ; avec `keepPrevious`, les résultats précédents pendant un rechargement. */
  data: T | undefined;
  /** Vrai quand `data` vient de la requête précédente et qu'une nouvelle est en cours (à afficher atténué, jamais comme définitif). */
  stale: boolean;
  error: ResourceError | null;
  /** Rejoue la requête (utile après une erreur). */
  reload: () => void;
  /** État forcé par `?etat=…` (mode `mock` seulement), sinon null. */
  preview: PreviewState | null;
}

interface Settled<T> {
  key: string;
  status: "error" | "empty" | "ready";
  data?: T;
  error?: ResourceError;
}

/** Lecture réelle : reçoit le client de l'API et un signal d'annulation (changement de clé, démontage). */
export type RemoteLoader<T> = (api: HttpClient, signal: AbortSignal) => Promise<T>;

export interface ResourceOptions<T> {
  /** Garde les résultats précédents visibles pendant un rechargement (recherche, filtres, pagination). */
  keepPrevious?: boolean;
  /**
   * Lecture depuis l'API réelle. Utilisée seulement en mode `api` ; sans elle, la ressource reste sur les données fictives
   * (écran pas encore branché).
   */
  remote?: RemoteLoader<T>;
}

// ------------------------------------------------------------------------------------------------ Invalidation

type InvalidationListener = (prefix: string) => void;
const listeners = new Set<InvalidationListener>();

/**
 * Relance toutes les ressources dont la clé commence par `prefix` (par exemple « equipments » après une création).
 * Les écrans montés se rechargent ; les autres liront des données fraîches à leur prochain affichage.
 */
export function invalidateResources(prefix: string): void {
  for (const listener of [...listeners]) listener(prefix);
}

const isAbortError = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

export function toResourceError(error: unknown): ResourceError {
  if (error instanceof ApiError) return { code: error.code, status: error.status, message: error.message };
  if (error instanceof NetworkError) return { code: "NETWORK_ERROR", status: 0, message: error.message };
  if (error instanceof MockApiError) return error;
  return { code: "INTERNAL_ERROR", status: 500, message: "Erreur inattendue" };
}

/**
 * Lecture d'un écran avec ses quatre états (chargement, erreur, vide, nominal).
 *
 * - Mode `mock` (défaut) : `load` lit les jeux de données fictifs après un délai simulé ; `?etat=…` force un état.
 * - Mode `api` avec `options.remote` : la requête réelle part immédiatement, sans délai simulé ; elle est annulée si la
 *   clé change ou si l'écran est démonté, et une réponse tardive n'écrase jamais un résultat plus récent.
 *
 * @param key identifie la requête (ressource + paramètres) : un changement relance le chargement.
 * @param load lit les données dans la « base » fournie (vide en aperçu « vide »). Peut lever `MockApiError`.
 * @param isEmpty indique si le résultat est « vide » au sens de l'écran.
 */
export function useResource<T>(
  key: string,
  load: (db: MockDb) => T,
  isEmpty: (data: T) => boolean,
  options: ResourceOptions<T> = {},
): Resource<T> {
  const { db, emptyDb, delayMs } = useMockData();
  const api = useApi();
  const requestedPreview = usePreviewState();
  const remote = api !== null && options.remote !== undefined;
  // Les aperçus d'état sont un outil des maquettes : en lecture réelle, on affiche ce que renvoie l'API.
  const preview = remote ? null : requestedPreview;
  const [reloadCount, setReloadCount] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  const loadRef = useRef(load);
  const isEmptyRef = useRef(isEmpty);
  const remoteRef = useRef(options.remote);
  useEffect(() => {
    loadRef.current = load;
    isEmptyRef.current = isEmpty;
    remoteRef.current = options.remote;
  });

  const requestKey = `${key}|${remote ? "api" : (preview ?? "-")}|${reloadCount}`;

  // Invalidation depuis une mutation : même effet que « Réessayer ».
  useEffect(() => {
    const listener: InvalidationListener = (prefix) => {
      if (key.startsWith(prefix)) setReloadCount((n) => n + 1);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [key]);

  useEffect(() => {
    if (remote && api) {
      const controller = new AbortController();
      let active = true;
      remoteRef.current!(api, controller.signal).then(
        (data) => {
          if (active) setSettled({ key: requestKey, status: isEmptyRef.current(data) ? "empty" : "ready", data });
        },
        (error: unknown) => {
          if (active && !isAbortError(error)) setSettled({ key: requestKey, status: "error", error: toResourceError(error) });
        },
      );
      return () => {
        active = false;
        controller.abort();
      };
    }

    // Aperçu « chargement » : la requête ne se termine jamais, l'écran reste sur son squelette.
    if (preview === "chargement") return;
    const timer = window.setTimeout(() => {
      if (preview === "erreur") {
        setSettled({ key: requestKey, status: "error", error: new MockApiError("SIMULATED_ERROR", 500, "Erreur simulée par l'aperçu ?etat=erreur") });
        return;
      }
      try {
        const data = loadRef.current(preview === "vide" ? emptyDb : db);
        setSettled({ key: requestKey, status: isEmptyRef.current(data) ? "empty" : "ready", data });
      } catch (error) {
        setSettled({ key: requestKey, status: "error", error: toResourceError(error) });
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [requestKey, preview, db, emptyDb, delayMs, remote, api]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  // Un 403 au chargement signifie que le rôle n'a pas accès à l'écran : la page entière devient « introuvable » (voir ScreenBoundary).
  if (remote && settled && settled.key === requestKey && settled.status === "error" && settled.error?.status === 403) throw new ScreenForbiddenError();

  // Un résultat d'une requête précédente (clé différente) ne vaut pas résultat de la requête courante : chargement.
  const current = settled && settled.key === requestKey ? settled : null;
  const previous = !current && options.keepPrevious && settled && settled.status !== "error" ? settled.data : undefined;
  return {
    status: current ? current.status : "loading",
    data: current ? current.data : previous,
    stale: previous !== undefined,
    error: current?.error ?? null,
    reload,
    preview,
  };
}
