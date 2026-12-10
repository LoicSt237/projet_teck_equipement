import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canRegisterServiceWorker, unregisterServiceWorkers } from "./serviceWorker";

const worker = readFileSync(join(process.cwd(), "public/sw.js"), "utf-8");
/** Le code sans les commentaires : les règles s'écrivent dans l'en-tête, seul le code compte pour les contrôles. */
const code = worker.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("source du service worker (aucun cache de données)", () => {
  it("n'intercepte que les navigations", () => {
    expect(code).toContain('request.mode !== "navigate"');
    expect(code).toMatch(/if \(request\.mode !== "navigate"\) return;/);
  });

  it("ne met jamais une réponse en cache : pas de cache.put ni de add pendant une requête", () => {
    expect(code).not.toMatch(/\.put\(/);
    expect(code).not.toMatch(/\.add\(/);
  });

  it("précache uniquement la page hors ligne et son icône, aucune route d'API ni de l'application", () => {
    const match = /const PRECACHE = \[([^\]]*)\]/.exec(code);
    expect(match).not.toBeNull();
    const entries = [...match![1].matchAll(/"([^"]+)"|OFFLINE_URL/g)].map((m) => m[1] ?? "/offline.html");
    expect(entries).toEqual(["/offline.html", "/icons/icon-192.png"]);
    expect(code).not.toMatch(/\/api|\/auth|index\.html/);
  });

  it("n'impose pas la mise à jour : skipWaiting seulement sur message de l'application", () => {
    const calls = [...code.matchAll(/skipWaiting\(\)/g)];
    expect(calls).toHaveLength(1);
    expect(code).toMatch(/SKIP_WAITING"\) self\.skipWaiting\(\)/);
  });

  it("réseau d'abord : la page hors ligne n'est servie qu'après un échec réseau", () => {
    expect(code).toMatch(/fetch\(request\)\.catch\(/);
  });
});

describe("enregistrement", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("n'enregistre pas hors production (développement et tests)", () => {
    expect(canRegisterServiceWorker()).toBe(false);
  });

  it("le retrait à la déconnexion supprime les enregistrements et les caches", async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistrations: () => Promise.resolve([{ unregister }, { unregister }]) } });
    vi.stubGlobal("caches", { keys: () => Promise.resolve(["a", "b"]), delete: deleteCache });
    await unregisterServiceWorkers();
    expect(unregister).toHaveBeenCalledTimes(2);
    expect(deleteCache).toHaveBeenCalledTimes(2);
  });

  it("le retrait ne lève jamais d'erreur quand l'API est absente ou échoue", async () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("caches", undefined);
    await expect(unregisterServiceWorkers()).resolves.toBeUndefined();
    vi.stubGlobal("navigator", { serviceWorker: { getRegistrations: () => Promise.reject(new Error("bloqué")) } });
    await expect(unregisterServiceWorkers()).resolves.toBeUndefined();
  });
});
