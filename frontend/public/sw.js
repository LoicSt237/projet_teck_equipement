/*
 * Service worker minimal d'EquipCore : il rend l'application installable et affiche une page claire sans réseau.
 *
 * Règles (voir openspec/changes/pwa-mobile) :
 *  - AUCUNE donnée n'est mise en cache : ni réponse d'API, ni page de l'application. Seule la page statique
 *    /offline.html (et l'icône qu'elle affiche) est précachée.
 *  - Il n'intercepte que les NAVIGATIONS (changement de page). Tout le reste (API, scripts, images) passe directement
 *    au réseau, sans passer par ce fichier : les requêtes d'authentification et de données ne sont jamais touchées.
 *  - Réseau d'abord ; la page hors ligne n'est servie qu'en cas d'échec réseau.
 *  - Pas de skipWaiting automatique : une nouvelle version attend que l'utilisateur choisisse de recharger (message SKIP_WAITING).
 */
const CACHE = "equipcore-offline-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  // Supprime les caches des versions précédentes de ce worker.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return;
  event.respondWith(
    fetch(request).catch(() => caches.open(CACHE).then((cache) => cache.match(OFFLINE_URL))),
  );
});
