import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { buildQrMatrix } from "../components/QrCode";
import { formatInventoryNumber, normalizeInventoryNumber, parseInventoryNumber } from "./inventoryNumber";
import { equipmentQrUrl, parseScanned } from "./qr";

const ID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";

/** Rend une matrice en pixels RGBA (marge calme comprise) comme le ferait une caméra, pour la faire relire par un vrai décodeur. */
function toImage(matrix: { size: number; dark: boolean[] }, scale = 6, quiet = 4) {
  const side = (matrix.size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (!matrix.dark[y * matrix.size + x]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = ((y + quiet) * scale + dy) * side + (x + quiet) * scale + dx;
          data[px * 4] = data[px * 4 + 1] = data[px * 4 + 2] = 0;
        }
      }
    }
  }
  return { data, side };
}

describe("contenu du QR code", () => {
  it("encode exactement l'adresse de la fiche, et rien d'autre (relecture par un décodeur)", async () => {
    const url = equipmentQrUrl("https://parc.exemple.cm", ID);
    const { data, side } = toImage(await buildQrMatrix(url));
    const decoded = jsQR(data, side, side);
    expect(decoded?.data).toBe(`https://parc.exemple.cm/e/${ID}`);
  });

  it("l'adresse ne contient aucune donnée de l'équipement ni secret", () => {
    const url = equipmentQrUrl("http://localhost:5173/", ID);
    expect(url).toBe(`http://localhost:5173/e/${ID}`);
    expect(new URL(url).search).toBe("");
    expect(new URL(url).hash).toBe("");
  });

  it("la lecture d'un QR le fait revenir à l'identifiant (aller-retour)", async () => {
    const { data, side } = toImage(await buildQrMatrix(equipmentQrUrl("https://x.test", ID)));
    expect(parseScanned(jsQR(data, side, side)!.data)).toEqual({ kind: "id", id: ID });
  });
});

describe("interprétation d'un texte lu", () => {
  it.each([
    [`https://parc.exemple.cm/e/${ID}`, { kind: "id", id: ID }],
    [`http://192.168.1.20:5173/e/${ID}/`, { kind: "id", id: ID }],
    [`https://autre-domaine.test/e/${ID.toUpperCase()}`, { kind: "id", id: ID }],
    [`https://x.test/e/${ID}?utm=1#haut`, { kind: "id", id: ID }],
    [`  ${ID}  `, { kind: "id", id: ID }],
    ["INV-0042", { kind: "number", number: "INV-0042" }],
    ["inv42", { kind: "number", number: "INV-0042" }],
    ["42", { kind: "number", number: "INV-0042" }],
  ])("« %s » est reconnu", (raw, expected) => {
    expect(parseScanned(raw)).toEqual(expected);
  });

  it.each(["", "   ", "bonjour", "https://x.test/autre/page", `https://x.test/e/pas-un-uuid`, `https://x.test/e/${ID}/extra`, "javascript:alert(1)", "http://", "INV-", "0"])(
    "« %s » n'est pas reconnu",
    (raw) => {
      expect(parseScanned(raw)).toBeNull();
    },
  );
});

describe("numéro d'inventaire (parité avec l'API)", () => {
  it("même format et même lecture que src/shared/inventory-number.ts", () => {
    for (const n of [1, 9, 42, 999, 10_000, 2_000_000]) expect(parseInventoryNumber(formatInventoryNumber(n))).toBe(n);
    expect(formatInventoryNumber(42)).toBe("INV-0042");
    expect(normalizeInventoryNumber(" inv 42 ")).toBe("INV-0042");
    expect(normalizeInventoryNumber("x")).toBeNull();
  });
});
