import { useCallback, useEffect, useRef, useState } from "react";
import type { MockDb } from "../types";
import { useMockData } from "./MockDataContext";
import { usePreviewState, type PreviewState } from "./preview";

/** Erreur simulée, au format des erreurs de l'API (code stable + statut HTTP). */
export class MockApiError extends Error {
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
  /** Présent quand le statut est « ready » ou « empty ». */
  data: T | undefined;
  error: MockApiError | null;
  /** Rejoue la requête (utile après une erreur). */
  reload: () => void;
  /** État forcé par `?etat=…`, sinon null. */
  preview: PreviewState | null;
}

interface Settled<T> {
  key: string;
  status: "error" | "empty" | "ready";
  data?: T;
  error?: MockApiError;
}

/**
 * Fournisseur de données fictives : lit les jeux de données après un délai simulé et expose les quatre états d'un écran
 * (chargement, erreur, vide, nominal). Au recodage, SEULE cette couche est remplacée par de vrais appels à l'API.
 *
 * @param key identifie la requête (ressource + paramètres) : un changement relance le chargement.
 * @param load lit les données dans la « base » fournie (vide en aperçu « vide »). Peut lever `MockApiError`.
 * @param isEmpty indique si le résultat est « vide » au sens de l'écran.
 */
export function useResource<T>(key: string, load: (db: MockDb) => T, isEmpty: (data: T) => boolean): Resource<T> {
  const { db, emptyDb, delayMs } = useMockData();
  const preview = usePreviewState();
  const [reloadCount, setReloadCount] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  const loadRef = useRef(load);
  const isEmptyRef = useRef(isEmpty);
  useEffect(() => {
    loadRef.current = load;
    isEmptyRef.current = isEmpty;
  });

  const requestKey = `${key}|${preview ?? "-"}|${reloadCount}`;

  useEffect(() => {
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
        const known = error instanceof MockApiError ? error : new MockApiError("INTERNAL_ERROR", 500, "Erreur inattendue");
        setSettled({ key: requestKey, status: "error", error: known });
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [requestKey, preview, db, emptyDb, delayMs]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  // Un résultat d'une requête précédente (clé différente) ne vaut pas résultat de la requête courante : chargement.
  const current = settled && settled.key === requestKey ? settled : null;
  return {
    status: current ? current.status : "loading",
    data: current?.data,
    error: current?.error ?? null,
    reload,
    preview,
  };
}
