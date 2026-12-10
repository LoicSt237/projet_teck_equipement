import { describe, expect, it } from "vitest";
import { packIds, unpackIds, validateAssign, validateReturn, validateTransfer, type AssignValues } from "./assignmentValidation";

const valid: AssignValues = { equipmentIds: "e1", assigneeType: "USER", assigneeId: "u1", expectedReturnAt: "", conditionOnAssign: "", notes: "" };
const assign = (patch: Partial<AssignValues>) => validateAssign({ ...valid, ...patch });

describe("affecter", () => {
  it("un formulaire complet est valide, retour prévu facultatif", () => {
    expect(assign({})).toEqual({});
  });

  it("exige au moins un équipement et un bénéficiaire, avec un message qui dit quoi faire", () => {
    const e = assign({ equipmentIds: "", assigneeId: "" });
    expect(e.equipmentIds).toBe("Choisissez au moins un équipement.");
    expect(e.assigneeId).toBe("Choisissez le bénéficiaire.");
  });

  it("limite l'affectation groupée à 200 équipements, comme l'API", () => {
    const ids = (n: number) => packIds(Array.from({ length: n }, (_, i) => `e${i}`));
    expect(assign({ equipmentIds: ids(200) }).equipmentIds).toBeUndefined();
    expect(assign({ equipmentIds: ids(201) }).equipmentIds).toMatch(/200 équipements au plus/);
  });

  it("refuse un type de bénéficiaire inconnu et une date illisible ou inexistante", () => {
    expect(assign({ assigneeType: "ROBOT" }).assigneeType).toBeDefined();
    expect(assign({ expectedReturnAt: "bientôt" }).expectedReturnAt).toBe("Saisissez une date valide.");
    expect(assign({ expectedReturnAt: "2026-02-30" }).expectedReturnAt).toBeDefined();
    expect(assign({ expectedReturnAt: "2026-12-15" }).expectedReturnAt).toBeUndefined();
  });

  it("limite l'état à la remise (300) et les notes (1 000, avec le nombre en trop)", () => {
    expect(assign({ conditionOnAssign: "x".repeat(300) }).conditionOnAssign).toBeUndefined();
    expect(assign({ conditionOnAssign: "x".repeat(301) }).conditionOnAssign).toBeDefined();
    expect(assign({ notes: "x".repeat(1007) }).notes).toMatch(/7 en trop/);
  });

  it("packIds et unpackIds sont réciproques, et une chaîne vide donne une liste vide", () => {
    expect(unpackIds(packIds(["a", "b"]))).toEqual(["a", "b"]);
    expect(unpackIds("")).toEqual([]);
  });
});

describe("transférer", () => {
  const validate = validateTransfer("u-actuel");

  it("exige un nouvel utilisateur et refuse le détenteur actuel", () => {
    expect(validate({ toUserId: "", reason: "" }).toUserId).toBe("Choisissez le nouvel utilisateur.");
    expect(validate({ toUserId: "u-actuel", reason: "" }).toUserId).toBe("L'équipement est déjà affecté à cet utilisateur.");
    expect(validate({ toUserId: "u-autre", reason: "" })).toEqual({});
  });

  it("le motif est limité à 500 caractères", () => {
    expect(validate({ toUserId: "u-autre", reason: "x".repeat(500) }).reason).toBeUndefined();
    expect(validate({ toUserId: "u-autre", reason: "x".repeat(520) }).reason).toMatch(/20 en trop/);
  });
});

describe("retourner", () => {
  it("exige l'état au retour parmi bon / endommagé / perdu", () => {
    expect(validateReturn({ condition: "", notes: "" }).condition).toBe("Indiquez l'état de l'équipement au retour.");
    for (const c of ["GOOD", "DAMAGED", "LOST"]) expect(validateReturn({ condition: c, notes: "" })).toEqual({});
    expect(validateReturn({ condition: "BROKEN", notes: "" }).condition).toBeDefined();
  });

  it("les notes sont limitées à 1 000 caractères", () => {
    expect(validateReturn({ condition: "GOOD", notes: "x".repeat(1001) }).notes).toMatch(/1 en trop/);
  });
});
