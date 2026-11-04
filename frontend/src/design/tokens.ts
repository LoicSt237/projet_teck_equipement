/**
 * Lecture typée des jetons de couleur de src/styles/tokens.css (source unique).
 * Sert au catalogue de design (valeurs et contrastes affichés) et au test de contraste WCAG : une seule analyse,
 * donc impossible que l'affichage et le test divergent.
 */
import rawCss from "../styles/tokens.css?raw";

export type Rgb = [number, number, number];
export type Theme = Record<string, Rgb>;
export type ThemeName = "light" | "dark";

const css = rawCss.replace(/\r\n/g, "\n");

function parseBlock(selector: string): Theme {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`Bloc de jetons introuvable : ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const theme: Theme = {};
  for (const m of css.slice(open + 1, close).matchAll(/--color-([a-z0-9-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
    theme[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return theme;
}

export const themes: Record<ThemeName, Theme> = {
  light: parseBlock(':root,\n[data-theme="light"]'),
  dark: parseBlock('[data-theme="dark"]'),
};

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Rapport de contraste WCAG entre deux couleurs. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Couleur `fg` posée avec une opacité `alpha` sur `bg` (fond teinté des badges). */
export function mix(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha))) as Rgb;
}

/** Valeur CSS prête à poser en style (pastilles d'aperçu uniquement). */
export function toCss([r, g, b]: Rgb): string {
  return `rgb(${r} ${g} ${b})`;
}

/** Notation hexadécimale, pour la lecture humaine dans le catalogue. */
export function toHex(color: Rgb): string {
  return "#" + color.map((c) => c.toString(16).padStart(2, "0")).join("");
}

/** « 4,69:1 » au format français. */
export function formatRatio(ratio: number): string {
  return `${ratio.toFixed(2).replace(".", ",")}:1`;
}
