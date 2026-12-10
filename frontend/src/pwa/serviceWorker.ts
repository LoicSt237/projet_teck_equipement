/**
 * Enregistrement du service worker (`public/sw.js`). Uniquement en production et en contexte sécurisé (HTTPS ou localhost) :
 * jamais en développement ni dans les tests, pour éviter les caches fantômes.
 */
export const SW_URL = "/sw.js";

export function canRegisterServiceWorker(): boolean {
  return import.meta.env.PROD && typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator;
}

/** Enregistre le worker une fois la page chargée ; retourne l'enregistrement, ou null si le contexte ne s'y prête pas. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!canRegisterServiceWorker()) return null;
  try {
    return await navigator.serviceWorker.register(SW_URL, { scope: "/" });
  } catch {
    // Un échec d'enregistrement ne doit jamais empêcher l'application de fonctionner.
    return null;
  }
}

/**
 * Retire les service workers et les caches gérés par l'application (à la déconnexion) : aucune donnée de la session ne doit
 * subsister dans le navigateur. Sans effet, et sans erreur, quand l'API n'existe pas.
 */
export async function unregisterServiceWorkers(): Promise<void> {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Nettoyage au mieux : ne bloque jamais la déconnexion.
  }
}
