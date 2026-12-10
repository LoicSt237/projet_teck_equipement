import { describe, expect, it } from "vitest";
import { sameName, validateDepartment } from "./departmentValidation";

const ok = { name: "Logistique", description: "", isActive: "true" };

describe("validateDepartment", () => {
  it("accepte un nom correct, description facultative", () => {
    expect(validateDepartment(ok)).toEqual({});
  });
  it("le nom est obligatoire puis de 2 à 100 caractères, espaces de bord ignorés", () => {
    expect(validateDepartment({ ...ok, name: "  " }).name).toBe("Saisissez le nom du département.");
    expect(validateDepartment({ ...ok, name: "A" }).name).toBe("Le nom doit contenir au moins 2 caractères.");
    expect(validateDepartment({ ...ok, name: "AB" })).toEqual({});
    expect(validateDepartment({ ...ok, name: "x".repeat(100) })).toEqual({});
    expect(validateDepartment({ ...ok, name: "x".repeat(104) }).name).toMatch(/4 en trop/);
  });
  it("la description est limitée à 500 caractères", () => {
    expect(validateDepartment({ ...ok, description: "x".repeat(500) })).toEqual({});
    expect(validateDepartment({ ...ok, description: "x".repeat(502) }).description).toMatch(/2 en trop/);
  });
});

describe("sameName", () => {
  it("ignore la casse et les espaces de bord", () => {
    expect(sameName(" Logistique ", "logistique")).toBe(true);
    expect(sameName("Logistique", "Logistique 2")).toBe(false);
  });
});
