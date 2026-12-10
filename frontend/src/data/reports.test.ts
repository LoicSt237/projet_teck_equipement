import { describe, expect, it } from "vitest";
import { buildEmptyDb, mockDb } from "./mock";
import { NOW } from "./mock/helpers";
import { computeReports, WARRANTY_HORIZON_DAYS } from "./reports";

const DAY = 86_400_000;
const reports = computeReports(mockDb, NOW);

describe("rapport « garanties à échéance »", () => {
  it("contient les garanties expirées et celles qui expirent sous 90 jours, jamais les équipements retirés", () => {
    expect(reports.warranty.length).toBeGreaterThan(0);
    for (const e of reports.warranty) {
      expect(e.status).not.toBe("RETIRED");
      expect(Date.parse(e.warrantyEndDate!)).toBeLessThanOrEqual(NOW + WARRANTY_HORIZON_DAYS * DAY);
    }
    expect(reports.warranty.some((e) => Date.parse(e.warrantyEndDate!) < NOW)).toBe(true); // expirées
    expect(reports.warranty.some((e) => Date.parse(e.warrantyEndDate!) > NOW)).toBe(true); // bientôt
  });

  it("exclut les garanties lointaines et les équipements sans date, et trie du plus urgent au moins urgent", () => {
    const ids = new Set(reports.warranty.map((e) => e.id));
    for (const e of mockDb.equipments) {
      const far = e.warrantyEndDate !== null && Date.parse(e.warrantyEndDate) > NOW + WARRANTY_HORIZON_DAYS * DAY;
      if (far || e.warrantyEndDate === null) expect(ids.has(e.id)).toBe(false);
    }
    const dates = reports.warranty.map((e) => Date.parse(e.warrantyEndDate!));
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
  });
});

describe("rapport « affectations en retard »", () => {
  it("ne contient que des affectations en cours dont le retour prévu est dépassé, les plus en retard d'abord", () => {
    expect(reports.overdue.length).toBeGreaterThan(0);
    for (const a of reports.overdue) {
      expect(a.status).toBe("ACTIVE");
      expect(Date.parse(a.expectedReturnAt!)).toBeLessThan(NOW);
    }
    const dates = reports.overdue.map((a) => Date.parse(a.expectedReturnAt!));
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
  });

  it("ignore les affectations terminées et celles sans retour prévu", () => {
    const ids = new Set(reports.overdue.map((a) => a.id));
    for (const a of mockDb.assignments) {
      if (a.status !== "ACTIVE" || a.expectedReturnAt === null) expect(ids.has(a.id)).toBe(false);
    }
  });
});

describe("rapport « à compléter » et valeur du parc", () => {
  it("liste exactement les équipements au statut à compléter", () => {
    expect(reports.toComplete.length).toBe(mockDb.equipments.filter((e) => e.status === "A_COMPLETER").length);
    expect(reports.toComplete.every((e) => e.serialNumber.startsWith("TMP-"))).toBe(true);
  });

  it("la valeur par catégorie s'additionne en la valeur totale, classée de la plus élevée à la plus faible", () => {
    const sum = mockDb.equipments.reduce((s, e) => s + (e.purchasePrice ?? 0), 0);
    expect(reports.totalValue).toBe(sum);
    expect(reports.valueByCategory.reduce((s, c) => s + c.total, 0)).toBe(sum);
    const totals = reports.valueByCategory.map((c) => c.total);
    expect([...totals].sort((a, b) => b - a)).toEqual(totals);
    expect(reports.valueByCategory.reduce((s, c) => s + c.count, 0)).toBe(mockDb.equipments.length);
  });

  it("signale les équipements sans prix, exclus de la somme (au lieu de les compter pour zéro en silence)", () => {
    const withoutPrice = mockDb.equipments.filter((e) => e.purchasePrice === null).length;
    expect(withoutPrice).toBeGreaterThan(0);
    expect(reports.valueByCategory.reduce((s, c) => s + c.withoutPrice, 0)).toBe(withoutPrice);
  });
});

describe("base vide", () => {
  it("tous les rapports sont vides et la valeur est nulle, sans erreur", () => {
    const empty = computeReports(buildEmptyDb(), NOW);
    expect(empty).toEqual({ warranty: [], overdue: [], toComplete: [], valueByCategory: [], totalValue: 0, equipmentCount: 0 });
  });
});
