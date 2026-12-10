import { useEffect, useSyncExternalStore } from "react";

/**
 * Registre des « occupations » de l'utilisateur : un formulaire modifié ou en cours d'envoi, un scan en cours. Tant qu'il y en a
 * une, l'application ne propose pas de recharger la page pour une mise à jour (le bandeau attend), pour ne jamais perdre une saisie.
 */
let count = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** À appeler dans un composant : déclare une occupation tant que `active` est vrai (et la retire au démontage). */
export function useBusy(active: boolean) {
  useEffect(() => {
    if (!active) return;
    count += 1;
    emit();
    return () => {
      count -= 1;
      emit();
    };
  }, [active]);
}

/** Vrai quand l'utilisateur est occupé (voir `useBusy`). */
export function useIsBusy(): boolean {
  return useSyncExternalStore(subscribe, () => count > 0, () => false);
}
