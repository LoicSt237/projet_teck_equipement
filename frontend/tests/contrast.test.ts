import { contrast, mix, themes } from "../src/design/tokens";

/**
 * Vérifie les rapports de contraste WCAG des paires de jetons sémantiques dans les deux thèmes.
 * Les valeurs viennent de src/design/tokens.ts, qui lit src/styles/tokens.css (source unique).
 */
const themeSets = { clair: themes.light, sombre: themes.dark };

const SURFACES = ["background", "surface", "surface-raised", "surface-sunken"];
const STATUS = ["success", "warning", "danger", "info"];

// [premier plan, arrière-plan, seuil minimal]
const TEXT = 4.5;
const UI = 3;

function pairs(): Array<[string, string, number]> {
  const list: Array<[string, string, number]> = [];
  for (const s of SURFACES) {
    list.push(["text", s, TEXT], ["text-muted", s, TEXT], ["text-subtle", s, TEXT]);
    list.push(["primary-text", s, TEXT], ["accent", s, TEXT]);
    for (const st of STATUS) list.push([st, s, TEXT]);
    list.push(["border-strong", s, UI], ["focus-ring", s, UI]);
  }
  list.push(["on-primary", "primary", TEXT], ["on-primary", "primary-hover", TEXT]);
  for (const n of [1, 2, 3, 4, 5]) for (const s of ["surface", "background"]) list.push([`chart-${n}`, s, UI]);
  list.push(["primary", "surface", UI], ["primary", "background", UI]);
  return list;
}

describe.each(Object.entries(themeSets))("contraste WCAG — thème %s", (_name, theme) => {
  it("définit tous les jetons nécessaires", () => {
    for (const key of [...SURFACES, ...STATUS, "text", "text-muted", "text-subtle", "primary", "primary-hover", "on-primary", "primary-text", "accent", "border-strong", "focus-ring"]) {
      expect(theme[key], `jeton manquant : ${key}`).toBeDefined();
    }
  });

  it.each(pairs())("%s sur %s ≥ %s:1", (fg, bg, min) => {
    const ratio = contrast(theme[fg], theme[bg]);
    expect(ratio, `${fg} sur ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
  });

  it.each(STATUS)("texte de statut %s lisible sur son fond teinté (fond à 12 pour cent)", (st) => {
    for (const s of ["surface", "surface-sunken"]) {
      const tinted = mix(theme[st], theme[s], 0.12);
      const ratio = contrast(theme[st], tinted);
      expect(ratio, `${st} sur fond teinté de ${s} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(TEXT);
    }
  });
});

describe("garde-fou du test", () => {
  it("détecte une paire insuffisante (gris clair sur blanc)", () => {
    expect(contrast([200, 200, 200], [255, 255, 255])).toBeLessThan(TEXT);
  });
});
