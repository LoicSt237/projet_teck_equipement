import { describe, expect, it } from "vitest";
import { mockDb } from "../../data/mock";
import { NOW } from "../../data/mock/helpers";
import type { Assignment, Equipment } from "../../data/types";
import { buildLifecycle, warrantyInfo } from "./lifecycle";

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString();
const equipment = (patch: Partial<Equipment> = {}): Equipment => ({ ...mockDb.equipments[0], ...patch });
const assignmentsOf = (id: string) => mockDb.assignments.filter((a) => a.equipmentId === id);

describe("buildLifecycle", () => {
  it("classe les événements du plus récent au plus ancien", () => {
    const eq = mockDb.equipments.find((e) => assignmentsOf(e.id).length >= 2)!;
    const events = buildLifecycle(eq, assignmentsOf(eq.id));
    const dates = events.map((e) => Date.parse(e.at));
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
  });

  it("contient l'enregistrement, l'achat et la mise en service quand ils sont connus", () => {
    const events = buildLifecycle(equipment({ purchaseDate: iso(-300), commissionedAt: iso(-290), supplier: { id: "s", name: "MobiPro" }, purchasePrice: 850000 }), []);
    const kinds = events.map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["registered", "purchased", "commissioned"]));
    const purchase = events.find((e) => e.kind === "purchased")!;
    expect(purchase.detail).toMatch(/850.000.FCFA/);
    expect(purchase.detail).toContain("auprès de MobiPro");
  });

  it("n'invente rien : sans date d'achat ni de mise en service, ces événements n'existent pas", () => {
    const events = buildLifecycle(equipment({ purchaseDate: null, commissionedAt: null, decommissionedAt: null }), []);
    expect(events.map((e) => e.kind)).toEqual(["registered"]);
  });

  it("affectation en cours : « Affecté à … » avec le type de bénéficiaire et le retour prévu", () => {
    const active = mockDb.assignments.find((a) => a.status === "ACTIVE" && a.expectedReturnAt)!;
    const eq = mockDb.equipments.find((e) => e.id === active.equipmentId)!;
    const events = buildLifecycle(eq, [active]);
    const assigned = events.find((e) => e.id === `assigned-${active.id}`)!;
    expect(assigned.title).toContain(`Affecté à ${active.assigneeName}`);
    expect(assigned.detail).toMatch(/Retour prévu le/);
    expect(events.some((e) => e.kind === "returned" || e.kind === "transferred")).toBe(false);
  });

  it("retour : événement de fin avec l'état au retour et la note ; un retour endommagé le dit", () => {
    const damaged = mockDb.assignments.find((a) => a.returnRecord?.condition === "DAMAGED")!;
    const eq = mockDb.equipments.find((e) => e.id === damaged.equipmentId)!;
    const returned = buildLifecycle(eq, [damaged]).find((e) => e.kind === "returned")!;
    expect(returned.title).toBe(`Retourné par ${damaged.assigneeName}`);
    expect(returned.detail).toMatch(/endommagé/i);
    expect(returned.detail).toContain(damaged.returnRecord!.notes!);
  });

  it("transfert : l'ancien détenteur n'en a plus la charge", () => {
    const transferred = mockDb.assignments.find((a) => a.status === "TRANSFERRED")!;
    const eq = mockDb.equipments.find((e) => e.id === transferred.equipmentId)!;
    const event = buildLifecycle(eq, [transferred]).find((e) => e.kind === "transferred")!;
    expect(event.title).toBe(`Transféré : ${transferred.assigneeName} n'en a plus la charge`);
  });

  it("équipement retiré : la mise hors service apparaît en premier", () => {
    const retired = mockDb.equipments.find((e) => e.status === "RETIRED")!;
    const events = buildLifecycle(retired, assignmentsOf(retired.id));
    expect(events[0].kind).toBe("decommissioned");
  });

  it("bénéficiaire supprimé : un libellé neutre, jamais « null »", () => {
    const a: Assignment = { ...mockDb.assignments[0], assigneeName: null };
    const text = JSON.stringify(buildLifecycle(mockDb.equipments.find((e) => e.id === a.equipmentId)!, [a]));
    expect(text).toContain("un bénéficiaire supprimé");
    expect(text).not.toMatch(/null|undefined/);
  });

  it("identifiants d'événements uniques (clés de liste stables)", () => {
    const eq = mockDb.equipments.find((e) => assignmentsOf(e.id).length >= 2)!;
    const ids = buildLifecycle(eq, assignmentsOf(eq.id)).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("warrantyInfo", () => {
  it("aucune date : « none », rien de calculé", () => {
    expect(warrantyInfo({ warrantyEndDate: null, purchaseDate: iso(-100) }, NOW)).toEqual({ state: "none", daysLeft: null, elapsed: null });
  });

  it("garantie lointaine : active, avec la part écoulée", () => {
    const info = warrantyInfo({ purchaseDate: iso(-100), warrantyEndDate: iso(100) }, NOW);
    expect(info.state).toBe("active");
    expect(info.daysLeft).toBe(100);
    expect(info.elapsed).toBeCloseTo(0.5, 2);
  });

  it("expire sous 90 jours : « bientôt » (même seuil que le rapport des garanties)", () => {
    expect(warrantyInfo({ purchaseDate: iso(-300), warrantyEndDate: iso(90) }, NOW).state).toBe("soon");
    expect(warrantyInfo({ purchaseDate: iso(-300), warrantyEndDate: iso(91) }, NOW).state).toBe("active");
  });

  it("garantie expirée : jours négatifs et 100 % écoulé", () => {
    const info = warrantyInfo({ purchaseDate: iso(-400), warrantyEndDate: iso(-10) }, NOW);
    expect(info.state).toBe("expired");
    expect(info.daysLeft).toBe(-10);
    expect(info.elapsed).toBe(1);
  });

  it("sans date d'achat : pas de part écoulée mais l'état reste connu", () => {
    const info = warrantyInfo({ purchaseDate: null, warrantyEndDate: iso(200) }, NOW);
    expect(info.state).toBe("active");
    expect(info.elapsed).toBeNull();
  });

  it("dates incohérentes (fin avant achat) : pas de division absurde", () => {
    const info = warrantyInfo({ purchaseDate: iso(10), warrantyEndDate: iso(5) }, NOW);
    expect(info.elapsed).toBeNull();
  });
});
