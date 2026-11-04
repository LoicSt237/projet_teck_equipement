import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import tokensCss from "../src/styles/tokens.css?raw";
import indexCss from "../src/styles/index.css?raw";

const root = resolve(__dirname, "..");
const tailwindConfig = readFileSync(join(root, "tailwind.config.ts"), "utf8");
const tokens = tokensCss.replace(/\r\n/g, "\n");

const remToPx = (rem: number) => rem * 16;

/** Valeurs --text-<rôle>-size / -line d'un bloc CSS, en pixels. */
function readScale(block: string) {
  const out: Record<string, { size: number; line: number }> = {};
  for (const m of block.matchAll(/--text-([a-z0-9-]+)-size:\s*([\d.]+)rem/g)) {
    out[m[1]] = { size: remToPx(Number(m[2])), line: 0 };
  }
  for (const m of block.matchAll(/--text-([a-z0-9-]+)-line:\s*([\d.]+)rem/g)) {
    if (out[m[1]]) out[m[1]].line = remToPx(Number(m[2]));
  }
  return out;
}

function blockAfter(marker: string): string {
  const start = tokens.indexOf(marker);
  if (start < 0) throw new Error(`Bloc introuvable : ${marker}`);
  const open = tokens.indexOf("{", start);
  // Les blocs @media contiennent un bloc imbriqué : on prend jusqu'à l'accolade fermante correspondante.
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i] === "{") depth++;
    if (tokens[i] === "}" && --depth === 0) return tokens.slice(open + 1, i);
  }
  throw new Error("Bloc non fermé");
}

const mobile = readScale(blockAfter(":root {"));
const desktop = { ...mobile, ...readScale(blockAfter("@media (min-width: 1024px)")) };

describe.each([
  ["mobile", mobile],
  ["bureau", desktop],
])("échelle typographique — %s", (_name, scale) => {
  it("aucun texte courant sous 14 px ; les identifiants mono descendent au plus à 13 px", () => {
    for (const role of ["body", "body-lg", "caption", "identifier", "h3", "h2", "h1"]) {
      expect(scale[role].size, role).toBeGreaterThanOrEqual(14);
    }
    expect(scale["label-mono"].size).toBeGreaterThanOrEqual(13);
  });

  it("les titres se distinguent nettement : au moins 1,2 entre h1, h2, h3 et le corps", () => {
    const steps: Array<[string, string]> = [
      ["h1", "h2"],
      ["h2", "h3"],
      ["h3", "body"],
    ];
    for (const [big, small] of steps) {
      const ratio = scale[big].size / scale[small].size;
      expect(ratio, `${big}/${small} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(1.2);
    }
  });

  it("chaque rôle a un interligne confortable (de 1,15 à 1,9 fois sa taille)", () => {
    for (const [role, { size, line }] of Object.entries(scale)) {
      expect(line, `interligne manquant : ${role}`).toBeGreaterThan(0);
      expect(line / size, role).toBeGreaterThanOrEqual(1.15);
      expect(line / size, role).toBeLessThanOrEqual(1.9);
    }
  });

  it("les rôles d'identifiant existent et le corps sert le texte courant à 15 px minimum", () => {
    expect(scale.identifier.size).toBeGreaterThanOrEqual(15);
    expect(scale["identifier-lg"].size).toBeGreaterThan(scale.identifier.size);
    expect(scale.body.size).toBeGreaterThanOrEqual(15);
  });
});

describe("texte clair sur fond sombre", () => {
  it("l'interlettrage du texte courant est ouvert en sombre seulement", () => {
    const light = tokens.match(/--tracking-text:\s*([\d.]+)em/)![1];
    const dark = tokens.match(/\[data-theme="dark"\] \{[^}]*--tracking-text:\s*([\d.]+)em/s)![1];
    expect(Number(light)).toBe(0);
    expect(Number(dark)).toBeGreaterThan(0);
    expect(Number(dark)).toBeLessThanOrEqual(0.02);
  });

  it("le corps, son grand format et la légende suivent ce jeton", () => {
    for (const role of ["body-lg", "body", "caption"]) {
      expect(tailwindConfig).toMatch(new RegExp(`(?:"${role}"|${role}):\\s*type\\("${role}",\\s*"400",\\s*"var\\(--tracking-text\\)"\\)`));
    }
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx|ts)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}
const sources = sourceFiles(join(root, "src")).map((file) => ({ file, text: readFileSync(file, "utf8") }));

describe("usage de la police mono", () => {
  it("n'est jamais transformée en majuscules : un identifiant s'affiche tel qu'il est saisi", () => {
    const offenders = sources.flatMap(({ file, text }) =>
      text
        .split("\n")
        .map((line, i) => ({ line, n: i + 1 }))
        .filter(({ line }) => /font-mono/.test(line) && /\buppercase\b/.test(line))
        .map(({ n }) => `${file}:${n}`),
    );
    expect(offenders).toEqual([]);
  });

  it("n'habille pas des libellés ou des chiffres de graphique : les valeurs de graphique utilisent des chiffres tabulaires", () => {
    for (const name of ["BarList", "DonutChart"]) {
      const text = readFileSync(join(root, `src/components/charts/${name}.tsx`), "utf8");
      expect(text, name).not.toMatch(/font-mono/);
      expect(text, name).toMatch(/tabular-nums/);
    }
  });
});

describe("longueur de ligne et retours à la ligne", () => {
  it("les paragraphes du catalogue sont limités à environ 65 caractères (max-w-prose)", () => {
    const page = readFileSync(join(root, "src/pages/design/DesignCatalogPage.tsx"), "utf8");
    const wide = page.split("\n").filter((l) => /<p\b/.test(l) && /max-w-(2xl|3xl|4xl|5xl|6xl)/.test(l));
    expect(wide).toEqual([]);
  });

  it("les titres sont équilibrés et les paragraphes évitent le mot orphelin", () => {
    expect(indexCss).toMatch(/h1,\s*h2,\s*h3,\s*h4\s*\{\s*text-wrap:\s*balance/);
    expect(indexCss).toMatch(/\bp\s*\{\s*text-wrap:\s*pretty/);
  });
});

describe("chargement des polices", () => {
  it("une police de secours aux métriques d'Inter précède les polices système", () => {
    expect(indexCss).toMatch(/@font-face\s*\{[^}]*font-family:\s*"Inter Fallback"[^}]*size-adjust/s);
    expect(tokens).toMatch(/--font-sans:\s*"Inter Variable",\s*"Inter Fallback",\s*system-ui/);
  });

  it("n'embarque que les deux familles utilisées", () => {
    const imports = [...indexCss.matchAll(/@import\s+"@fontsource[^"]*"/g)].map((m) => m[0]);
    expect(imports).toHaveLength(2);
  });
});
