import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file: string) => readFileSync(resolve(__dirname, "..", file), "utf8");
const tokens = read("src/styles/tokens.css");
const index = read("src/styles/index.css");

describe("mouvement", () => {
  it("aucune durée de jeton ne dépasse 400 ms", () => {
    const durations = [...tokens.matchAll(/--duration-[a-z]+:\s*(\d+)ms/g)].map((m) => Number(m[1]));
    expect(durations.length).toBeGreaterThanOrEqual(3);
    for (const d of durations) expect(d).toBeLessThanOrEqual(400);
  });

  it("neutralise animations et transitions quand l'utilisateur demande de réduire les animations", () => {
    const start = index.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(start).toBeGreaterThan(-1);
    const block = index.slice(start, index.indexOf("\n}\n", start));
    expect(block).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/animation-iteration-count:\s*1\s*!important/);
  });

  it("aucune courbe nommée ne dépasse sa cible (pas d'effet de rebond)", () => {
    const curves = [...tokens.matchAll(/--ease-[a-z]+:\s*cubic-bezier\(([^)]+)\)/g)];
    expect(curves.length).toBeGreaterThanOrEqual(3);
    for (const [, args] of curves) {
      const [, y1, , y2] = args.split(",").map((v) => Number(v.trim()));
      expect(y1, args).toBeGreaterThanOrEqual(0);
      expect(y1, args).toBeLessThanOrEqual(1);
      expect(y2, args).toBeLessThanOrEqual(1); // y2 > 1 = dépassement
      expect(y2, args).toBeGreaterThanOrEqual(0);
    }
  });

  it("n'anime que transform et opacité dans les images-clés", () => {
    const config = read("tailwind.config.ts");
    const keyframes = config.slice(config.indexOf("keyframes:"), config.indexOf("animation: {"));
    const props = [...keyframes.matchAll(/\b(opacity|transform)\b/g)].length;
    expect(props).toBeGreaterThan(0);
    expect(keyframes).not.toMatch(/\b(width|height|top|left|margin|padding)\s*:/);
  });
});

describe("grille", () => {
  it("la grille de page passe de 4 à 8 puis 12 colonnes", () => {
    expect(index).toMatch(/\.page-grid\s*\{[^}]*grid-cols-4[^}]*sm:grid-cols-8[^}]*lg:grid-cols-12/s);
  });

  it("l'entrée en cascade est plafonnée à 8 éléments", () => {
    expect(index).toMatch(/\.stagger > :nth-child\(n \+ 9\)\s*\{\s*animation:\s*none/);
  });
});
