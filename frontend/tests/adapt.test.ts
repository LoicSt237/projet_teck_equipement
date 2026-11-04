import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const config = readFileSync(resolve(__dirname, "../tailwind.config.ts"), "utf8");

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const full = join(dir, n);
    if (statSync(full).isDirectory()) return tsx(full);
    return /\.tsx$/.test(n) && !/\.test\./.test(n) ? [full] : [];
  });
}

describe("cibles tactiles", () => {
  it("la forme compacte (sm:min-h-N) n'est jamais réservée par la seule largeur d'écran : elle exige un pointeur précis", () => {
    const offenders = tsx(resolve(__dirname, "../src")).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ line, n: i + 1, file }))
        .filter(({ line }) => /(?<![:\w-])sm:min-[hw]-\d/.test(line))
        .map(({ file, n }) => `${file}:${n}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe("seuils de mise en page", () => {
  it("définit le palier 2xl (1536 px) utilisé par le sommaire du catalogue", () => {
    expect(config).toMatch(/"2xl":\s*"1536px"/);
  });
});

describe("adaptation tactile et mode de saisie", () => {
  it("le survol n'est appliqué qu'aux appareils qui savent survoler (pas de survol collé au toucher)", () => {
    expect(config).toMatch(/hoverOnlyWhenSupported:\s*true/);
  });

  it("expose les variantes coarse et fine selon le pointeur réel, pas la seule largeur d'écran", () => {
    expect(config).toMatch(/addVariant\("coarse",\s*"@media \(pointer: coarse\)"\)/);
    expect(config).toMatch(/addVariant\("fine",\s*"@media \(pointer: fine\)"\)/);
  });
});
