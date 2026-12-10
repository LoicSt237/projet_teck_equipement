import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

interface VercelConfig {
  rewrites?: Array<{ source: string; destination: string }>;
  headers?: HeaderRule[];
}

const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf-8")) as VercelConfig;

const headersFor = (source: string): Record<string, string> => {
  const rule = config.headers?.find((entry) => entry.source === source);
  expect(rule, `règle d'en-têtes pour ${source}`).toBeDefined();
  return Object.fromEntries(rule!.headers.map((h) => [h.key, h.value]));
};

describe("vercel.json (SPA et PWA)", () => {
  it("redirige toutes les routes SPA vers /index.html", () => {
    expect(config.rewrites).toContainEqual({ source: "/(.*)", destination: "/index.html" });
  });

  it("sert le service worker en JavaScript, sans cache durable", () => {
    const sw = headersFor("/sw.js");
    expect(sw["Content-Type"]).toContain("application/javascript");
    expect(sw["Cache-Control"]).toBe("no-cache");
  });

  it("sert le manifeste avec son type, sans cache durable", () => {
    const manifest = headersFor("/manifest.webmanifest");
    expect(manifest["Content-Type"]).toContain("application/manifest+json");
    expect(manifest["Cache-Control"]).toBe("no-cache");
  });

  it("la page hors ligne n'est pas mise en cache durablement", () => {
    expect(headersFor("/offline.html")["Cache-Control"]).toBe("no-cache");
  });

  it("ne donne un cache immuable qu'aux fichiers empreints de /assets/", () => {
    const immutableRules = (config.headers ?? []).filter((rule) =>
      rule.headers.some((h) => h.value.includes("immutable")),
    );
    expect(immutableRules).toHaveLength(1);
    expect(immutableRules[0]!.source).toBe("/assets/(.*)");
  });

  it("autorise la caméra pour l'application (scanner) mais pas le micro ni la position", () => {
    const global = headersFor("/(.*)");
    expect(global["Permissions-Policy"]).toContain("camera=(self)");
    expect(global["Permissions-Policy"]).toContain("microphone=()");
    expect(global["Permissions-Policy"]).toContain("geolocation=()");
  });
});
