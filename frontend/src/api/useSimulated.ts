import { useApi } from "../session/SessionProvider";

/**
 * Libellé d'un message de succès : en mode `mock` (aucune donnée n'est modifiée) on ajoute « (simulation) » pour ne pas
 * laisser croire que l'action a eu lieu ; en mode `api` l'action est réelle et le message est celui d'un succès.
 */
export function useSimulated(): (message: string) => string {
  const api = useApi();
  return (message) => (api === null ? `${message} (simulation)` : message);
}
