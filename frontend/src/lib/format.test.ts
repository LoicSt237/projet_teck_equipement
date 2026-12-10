import { describe, expect, it } from "vitest";
import { formatDate, formatFcfa, formatNumber, formatRelative, percent, pluralize } from "./format";

const NOW = Date.parse("2026-11-04T09:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NBSP = String.fromCharCode(0x00a0);
const NARROW_NBSP = String.fromCharCode(0x202f);
/** Normalise les espaces insécables (U+00A0) et fines (U+202F) en espace simple, pour comparer le texte. */
const plain = (s: string) => s.split(NBSP).join(" ").split(NARROW_NBSP).join(" ");

describe("formatNumber / formatFcfa", () => {
  it("sépare les milliers à la française", () => {
    expect(plain(formatNumber(1234567))).toBe("1 234 567");
    expect(formatNumber(0)).toBe("0");
  });

  it("le montant en FCFA utilise une espace insécable avant l'unité, pour ne jamais se couper", () => {
    expect(formatFcfa(850000)).toContain(`${NBSP}FCFA`);
    expect(formatFcfa(850000)).not.toContain(" FCFA"); // jamais une espace simple avant l'unité
    expect(plain(formatFcfa(124500000))).toBe("124 500 000 FCFA");
  });
});

describe("formatDate", () => {
  it("écrit la date en toutes lettres", () => {
    expect(formatDate("2026-11-04T12:00:00.000Z")).toBe("4 novembre 2026");
  });
});

describe("formatRelative", () => {
  it("à l'instant sous la minute", () => {
    expect(formatRelative(ago(20_000), NOW)).toBe("à l'instant");
  });
  it("minutes, heures, jours", () => {
    expect(formatRelative(ago(5 * MIN), NOW)).toBe("il y a 5 minutes");
    expect(formatRelative(ago(3 * HOUR), NOW)).toBe("il y a 3 heures");
    expect(formatRelative(ago(DAY), NOW)).toBe("hier");
    expect(formatRelative(ago(4 * DAY), NOW)).toBe("il y a 4 jours");
  });
  it("au-delà d'une semaine : la date complète", () => {
    expect(formatRelative(ago(30 * DAY), NOW)).toMatch(/octobre 2026|2026/);
  });
  it("une date future est aussi lisible (échéance)", () => {
    expect(formatRelative(new Date(NOW + 2 * DAY).toISOString(), NOW)).toBe("après-demain");
    expect(formatRelative(new Date(NOW + 4 * DAY).toISOString(), NOW)).toBe("dans 4 jours");
  });
});

describe("pluralize", () => {
  it("zéro et un au singulier, au-delà au pluriel (règle française)", () => {
    expect(pluralize(0, "équipement")).toBe("0 équipement");
    expect(pluralize(1, "équipement")).toBe("1 équipement");
    expect(plain(pluralize(2, "équipement"))).toBe("2 équipements");
    expect(plain(pluralize(1200, "équipement"))).toBe("1 200 équipements");
  });
  it("accepte un pluriel irrégulier", () => {
    expect(pluralize(3, "cheval", "chevaux")).toBe("3 chevaux");
    expect(pluralize(1, "cheval", "chevaux")).toBe("1 cheval");
  });
});

describe("percent", () => {
  it("arrondit et protège de la division par zéro", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(2, 3)).toBe(67);
    expect(percent(0, 0)).toBe(0);
    expect(percent(5, 0)).toBe(0);
  });
});
