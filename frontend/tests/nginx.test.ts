import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const conf = readFileSync(join(process.cwd(), "nginx.conf"), "utf-8");

/** Corps d'un bloc `location` exact (`location = /chemin { … }`). */
const block = (path: string) => {
  const start = conf.indexOf(`location = ${path} {`);
  expect(start, `bloc location = ${path}`).toBeGreaterThan(-1);
  return conf.slice(start, conf.indexOf("}", start));
};

describe("nginx.conf (PWA)", () => {
  it("sert le service worker en JavaScript, sans cache durable", () => {
    const sw = block("/sw.js");
    expect(sw).toContain("default_type application/javascript");
    expect(sw).toContain('Cache-Control "no-cache"');
  });

  it("sert le manifeste avec son type, sans cache durable", () => {
    const manifest = block("/manifest.webmanifest");
    expect(manifest).toContain("default_type application/manifest+json");
    expect(manifest).toContain('Cache-Control "no-cache"');
  });

  it("la page hors ligne n'est pas mise en cache durablement", () => {
    expect(block("/offline.html")).toContain('Cache-Control "no-cache"');
  });

  it("ne donne un cache immuable qu'aux fichiers empreints de /assets/", () => {
    const immutable = [...conf.matchAll(/immutable/g)];
    expect(immutable).toHaveLength(1);
    expect(conf.indexOf("immutable")).toBeGreaterThan(conf.indexOf("location /assets/"));
  });

  it("autorise la caméra pour l'application (scanner) mais pas le micro ni la position", () => {
    expect(conf).not.toMatch(/camera=\(\)/);
    expect(conf).toContain("camera=(self)");
    expect(conf).toContain("microphone=()");
    expect(conf).toContain("geolocation=()");
  });
});
