import { describe, expect, it } from "vitest";
import { mockDb } from "../../data/mock";
import { listEquipments } from "../../data/providers";
import { isIsoDate, parseFilters, SORT_OPTIONS, toQuery, hasActiveFilters } from "./filters";

const parse = (qs: string) => parseFilters(new URLSearchParams(qs));

describe("tri par date d'ajout", () => {
  it("propose plus récents ET plus anciens, tous deux sur createdAt, sens opposés", () => {
    const recents = SORT_OPTIONS.find((o) => o.value === "recents")!;
    const anciens = SORT_OPTIONS.find((o) => o.value === "anciens")!;
    expect([recents.sortBy, recents.sortOrder]).toEqual(["createdAt", "desc"]);
    expect([anciens.sortBy, anciens.sortOrder]).toEqual(["createdAt", "asc"]);
  });

  it("le tri « anciens » renvoie les fiches de la plus ancienne à la plus récente", () => {
    const filters = parse("tri=anciens");
    const page = listEquipments(mockDb, toQuery(filters, 1000));
    const dates = page.items.map((e) => e.createdAt);
    expect(dates).toEqual([...dates].sort());
  });
});

describe("isIsoDate", () => {
  it("n'accepte que des dates réelles au format AAAA-MM-JJ", () => {
    expect(isIsoDate("2026-11-04")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("04/11/2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("période dans l'adresse", () => {
  it("lit du / au et active les filtres", () => {
    const f = parse("du=2026-01-10&au=2026-03-05");
    expect([f.from, f.to]).toEqual(["2026-01-10", "2026-03-05"]);
    expect(hasActiveFilters(f)).toBe(true);
    expect(toQuery(f)).toMatchObject({ createdFrom: "2026-01-10", createdTo: "2026-03-05" });
  });

  it("une période absente n'ajoute aucune borne", () => {
    const f = parse("");
    expect(toQuery(f).createdFrom).toBeUndefined();
    expect(toQuery(f).createdTo).toBeUndefined();
    expect(hasActiveFilters(f)).toBe(false);
  });

  it("ignore une date illisible ou inexistante au lieu de planter", () => {
    const f = parse("du=demain&au=2026-02-30");
    expect([f.from, f.to]).toEqual(["", ""]);
  });

  it("ignore une fin antérieure au début (lien modifié à la main) : jamais de période impossible", () => {
    const f = parse("du=2026-05-01&au=2026-04-01");
    expect([f.from, f.to]).toEqual(["2026-05-01", ""]);
  });

  it("accepte une seule borne", () => {
    expect(parse("du=2026-05-01").to).toBe("");
    expect(parse("au=2026-05-01").from).toBe("");
  });
});

describe("filtre de période sur les données fictives (simulé : l'API n'a pas ce filtre)", () => {
  const all = listEquipments(mockDb, { limit: 1000 }).items;
  const day = (e: { createdAt: string }) => e.createdAt.slice(0, 10);

  it("garde les fiches ajoutées dans la période, bornes incluses", () => {
    const sorted = [...all].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const from = day(sorted[20]);
    const to = day(sorted[60]);
    const result = listEquipments(mockDb, { createdFrom: from, createdTo: to, limit: 1000 }).items;
    expect(result.length).toBeGreaterThan(0);
    for (const e of result) expect(day(e) >= from && day(e) <= to).toBe(true);
    // Les bornes sont incluses : toute fiche du premier et du dernier jour est présente.
    expect(result.filter((e) => day(e) === from).length).toBe(all.filter((e) => day(e) === from).length);
    expect(result.filter((e) => day(e) === to).length).toBe(all.filter((e) => day(e) === to).length);
  });

  it("une période sans fiche donne une liste vide", () => {
    expect(listEquipments(mockDb, { createdFrom: "1999-01-01", createdTo: "1999-12-31" }).items).toEqual([]);
  });

  it("se combine avec les autres filtres", () => {
    const available = listEquipments(mockDb, { status: "AVAILABLE", limit: 1000 }).items;
    const to = day(available[0]);
    const result = listEquipments(mockDb, { status: "AVAILABLE", createdTo: to, limit: 1000 }).items;
    expect(result.every((e) => e.status === "AVAILABLE" && day(e) <= to)).toBe(true);
  });
});
