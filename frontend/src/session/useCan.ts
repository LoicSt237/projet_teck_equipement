import { useApi, useOptionalSession } from "./SessionProvider";
import { isAllowed, type Action } from "./permissions";

/**
 * Droit d'affichage d'une action pour l'utilisateur courant. En mode `mock` tout est permis (administrateur de
 * démonstration) ; en mode `api`, la matrice miroir du backend décide. L'API reste l'autorité : un 403 s'affiche sur place.
 */
export function useCan(): (action: Action) => boolean {
  const api = useApi();
  const session = useOptionalSession();
  return (action) => (api === null ? true : isAllowed(action, session?.role ?? null));
}
