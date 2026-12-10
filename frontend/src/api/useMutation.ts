import { useCallback, useEffect, useRef, useState } from "react";
import { toResourceError, type ResourceError } from "../data/providers/useResource";

export type MutationResult<R> = { ok: true; data: R } | { ok: false; error: ResourceError; cause: unknown };

export interface Mutation<A extends unknown[], R> {
  /**
   * Lance l'opération. Ne lève jamais : l'issue est renvoyée. Un second appel pendant que le premier est en cours
   * (double clic, Entrée répétée) ne relance rien et reçoit l'issue du premier : une seule requête part.
   */
  run: (...args: A) => Promise<MutationResult<R>>;
  /** Vrai pendant l'envoi : le bouton de validation doit être inactif. */
  pending: boolean;
  /** Dernière erreur, effacée au prochain envoi. */
  error: ResourceError | null;
  reset: () => void;
}

/**
 * Enveloppe une opération qui modifie des données (suppression, affectation, clôture…) : état d'envoi, anti double envoi,
 * erreur normalisée. En mode `mock`, l'opération passée est la simulation (message « simulation », aucune requête).
 */
export function useMutation<A extends unknown[], R>(operation: (...args: A) => Promise<R>): Mutation<A, R> {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ResourceError | null>(null);
  const inFlight = useRef<Promise<MutationResult<R>> | null>(null);
  const operationRef = useRef(operation);
  useEffect(() => {
    operationRef.current = operation;
  });

  const run = useCallback((...args: A): Promise<MutationResult<R>> => {
    if (inFlight.current) return inFlight.current;
    setPending(true);
    setError(null);
    const promise = (async (): Promise<MutationResult<R>> => {
      try {
        return { ok: true, data: await operationRef.current(...args) };
      } catch (cause) {
        const normalized = toResourceError(cause);
        setError(normalized);
        return { ok: false, error: normalized, cause };
      } finally {
        inFlight.current = null;
        setPending(false);
      }
    })();
    inFlight.current = promise;
    return promise;
  }, []);

  const reset = useCallback(() => setError(null), []);
  return { run, pending, error, reset };
}
