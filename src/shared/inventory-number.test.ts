import { describe, expect, it } from "vitest";
import { formatInventoryNumber, parseInventoryNumber } from "./inventory-number";

describe("numéro d'inventaire", () => {
  it("formate sur au moins quatre chiffres, sans plafond", () => {
    expect(formatInventoryNumber(1)).toBe("INV-0001");
    expect(formatInventoryNumber(42)).toBe("INV-0042");
    expect(formatInventoryNumber(12345)).toBe("INV-12345");
  });

  it.each(["INV-0042", "inv-0042", "INV0042", "inv 42", "  42 ", "0042", "42"])("lit « %s » comme 42", (raw) => {
    expect(parseInventoryNumber(raw)).toBe(42);
  });

  it.each(["", "INV-", "INV-abc", "42a", "-42", "0", "INV-0", "4.2", "1234567890", "INV-42-1", "DROP TABLE"])("refuse « %s »", (raw) => {
    expect(parseInventoryNumber(raw)).toBeNull();
  });

  it("revient à l'identique : format puis lecture", () => {
    for (const n of [1, 9, 10, 999, 10_000, 2_000_000]) expect(parseInventoryNumber(formatInventoryNumber(n))).toBe(n);
  });
});
