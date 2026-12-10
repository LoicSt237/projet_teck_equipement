import { expect, test } from "@playwright/test";

/**
 * Planche d'étiquettes en mode impression (média « print » émulé, puis vrai PDF A4 produit par Chrome) : aucune étiquette coupée,
 * pages complètes de 21, rien d'autre que la planche sur la feuille.
 */
const id = (n: number) => `b1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const idsOf = (count: number) => Array.from({ length: count }, (_, i) => id(i + 1)).join(",");

/** Nombre de pages d'un PDF Chrome : le dictionnaire /Pages porte /Count. */
function pdfPageCount(buffer: Buffer): number {
  const text = buffer.toString("latin1");
  const counts = [...text.matchAll(/\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  if (counts.length === 0) throw new Error("Nombre de pages introuvable dans le PDF");
  return Math.max(...counts);
}

for (const [count, pages] of [
  [1, 1],
  [12, 1],
  [50, 3],
] as const) {
  test(`${count} étiquette(s) : ${pages} page(s) A4, aucune étiquette coupée`, async ({ page }) => {
    await page.goto(`/etiquettes?ids=${idsOf(count)}`);
    await expect(page.locator(".label")).toHaveCount(count);
    // Tous les QR sont dessinés avant de mesurer ou d'imprimer.
    await expect(page.locator(".label svg[role=img]")).toHaveCount(count);

    await page.emulateMedia({ media: "print" });
    // Rien d'autre que la planche : coque, menus et réglages disparaissent.
    await expect(page.getByRole("complementary")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Étiquettes" })).toBeHidden();

    const geometry = await page.evaluate(() =>
      [...document.querySelectorAll(".label-page")].map((p) => {
        const box = p.getBoundingClientRect();
        const labels = [...p.querySelectorAll(".label")].map((l) => l.getBoundingClientRect());
        return {
          width: box.width,
          height: box.height,
          inside: labels.every((r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5),
          labels: labels.length,
        };
      }),
    );
    expect(geometry).toHaveLength(pages);
    expect(geometry.reduce((n, g) => n + g.labels, 0)).toBe(count);
    for (const g of geometry) {
      expect(g.inside).toBe(true);
      expect(g.width).toBeLessThanOrEqual(190 * 3.7796 + 1); // 190 mm utiles sur A4 avec 10 mm de marge
      expect(g.height).toBeLessThanOrEqual(277 * 3.7796); // 277 mm utiles
    }

    // Vrai PDF A4 produit par le moteur d'impression : le nombre de pages est celui attendu.
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdfPageCount(pdf)).toBe(pages);
  });
}
