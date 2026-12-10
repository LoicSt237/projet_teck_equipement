import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf-8");
const manifest = JSON.parse(read("public/manifest.webmanifest")) as {
  name: string;
  short_name: string;
  lang: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
  shortcuts?: { url: string }[];
};

/** Dimensions lues dans l'en-tête d'un PNG (octets 16 à 24). */
const pngSize = (file: string) => {
  const buffer = readFileSync(join(root, "public", file));
  return `${buffer.readUInt32BE(16)}x${buffer.readUInt32BE(20)}`;
};

describe("manifeste de l'application", () => {
  it("déclare les champs requis pour l'installation", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.lang).toBe("fr");
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("start_url est dans le scope, et le scope couvre toute l'application", () => {
    expect(manifest.scope).toBe("/");
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
    for (const shortcut of manifest.shortcuts ?? []) expect(shortcut.url.startsWith(manifest.scope)).toBe(true);
  });

  it("fournit des icônes 192 et 512 px et une icône maskable, toutes présentes et à la bonne taille", () => {
    const sizes = manifest.icons.filter((i) => (i.purpose ?? "any") === "any").map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    for (const icon of manifest.icons) {
      const file = icon.src.replace(/^\//, "");
      expect(existsSync(join(root, "public", file)), `${icon.src} existe`).toBe(true);
      expect(pngSize(file), `${icon.src} fait ${icon.sizes}`).toBe(icon.sizes);
    }
  });

  it("l'icône pour iOS existe en 180 px", () => {
    expect(pngSize("icons/apple-touch-icon.png")).toBe("180x180");
  });
});

/** Valeur hexadécimale d'un jeton « R G B » de tokens.css (n-ième occurrence : 0 = thème clair, 1 = thème sombre). */
const tokenHex = (name: string, occurrence: number) => {
  const matches = [...read("src/styles/tokens.css").matchAll(new RegExp(`--color-${name}:\\s*(\\d+) (\\d+) (\\d+)`, "g"))];
  const [, r, g, b] = matches[occurrence]!;
  return "#" + [r, g, b].map((v) => Number(v).toString(16).padStart(2, "0")).join("");
};

describe("couleurs du manifeste et de la barre du navigateur : égales aux jetons du design system", () => {
  it("theme-color clair = couleur principale, sombre = fond sombre ; fond du manifeste = fond clair", () => {
    const html = read("index.html");
    expect(html).toContain(`content="${tokenHex("primary", 0)}" media="(prefers-color-scheme: light)"`);
    expect(html).toContain(`content="${tokenHex("background", 1)}" media="(prefers-color-scheme: dark)"`);
    expect(manifest.theme_color).toBe(tokenHex("primary", 0));
    expect(manifest.background_color).toBe(tokenHex("background", 0));
  });
});

describe("index.html", () => {
  const html = read("index.html");

  it("relie le manifeste et l'icône iOS", () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"');
  });

  it("couvre tout l'écran (zones sûres) et colore la barre du navigateur dans les deux thèmes", () => {
    expect(html).toContain("viewport-fit=cover");
    expect(html).toMatch(/name="theme-color"[^>]*prefers-color-scheme: light/);
    expect(html).toMatch(/name="theme-color"[^>]*prefers-color-scheme: dark/);
  });
});
