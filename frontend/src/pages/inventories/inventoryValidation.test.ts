import { describe, expect, it } from "vitest";
import { validateCampaign, validateNote } from "./inventoryValidation";

describe("titre de campagne", () => {
  it("est obligatoire, avec un exemple", () => {
    expect(validateCampaign({ title: "   ", departmentId: "" }).title).toMatch(/Donnez un titre/);
  });
  it("3 à 150 caractères, espaces ignorés", () => {
    expect(validateCampaign({ title: " ab ", departmentId: "" }).title).toBe("Le titre doit contenir au moins 3 caractères.");
    expect(validateCampaign({ title: "abc", departmentId: "" })).toEqual({});
    expect(validateCampaign({ title: "x".repeat(150), departmentId: "" })).toEqual({});
    expect(validateCampaign({ title: "x".repeat(155), departmentId: "" }).title).toMatch(/5 en trop/);
  });
});

describe("note de pointage", () => {
  it("facultative, 500 caractères au plus", () => {
    expect(validateNote({ note: "" })).toEqual({});
    expect(validateNote({ note: "x".repeat(500) })).toEqual({});
    expect(validateNote({ note: "x".repeat(503) }).note).toMatch(/3 en trop/);
  });
});
