import { useCallback, useEffect, useState } from "react";
import { canRegisterServiceWorker } from "./serviceWorker";

export interface UpdateAvailable {
  /** Une nouvelle version est installée et attend le feu vert de l'utilisateur. */
  available: boolean;
  /** Active la nouvelle version puis recharge la page (à l'initiative de l'utilisateur seulement). */
  reload(): void;
  /** Masque le bandeau jusqu'à la prochaine détection. */
  dismiss(): void;
}

/**
 * Détecte une nouvelle version du service worker (état « waiting »). Rien n'est jamais rechargé automatiquement : l'application
 * continue de fonctionner, et c'est le bouton « Recharger » qui envoie SKIP_WAITING puis recharge à l'activation.
 */
export function useUpdateAvailable(): UpdateAvailable {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!canRegisterServiceWorker()) return;
    let cancelled = false;
    const watch = (registration: ServiceWorkerRegistration) => {
      // Une version déjà en attente (installée pendant une visite précédente) compte aussi.
      if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const next = registration.installing;
        next?.addEventListener("statechange", () => {
          if (next.state === "installed" && navigator.serviceWorker.controller) {
            setWaiting(next);
            setDismissed(false);
          }
        });
      });
    };
    void navigator.serviceWorker.getRegistration().then((registration) => {
      if (registration && !cancelled) watch(registration);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = useCallback(() => {
    if (!waiting) return;
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

  return { available: waiting !== null && !dismissed, reload, dismiss: () => setDismissed(true) };
}
