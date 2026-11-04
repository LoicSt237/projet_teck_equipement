import { describe, expect, it } from "vitest";
import { MAX_LIMIT, paginationSchema, resolveSort, sliceForPage, toSkipTake } from "./pagination";

describe("pagination", () => {
  it("valeurs par défaut", () => {
    expect(paginationSchema.parse({})).toMatchObject({ page: 1, limit: 20, sortOrder: "desc" });
  });
  it("page 2, limit 10 sur 25 éléments → éléments 11 à 20", () => {
    const items = Array.from({ length: 25 }, (_, i) => i + 1);
    const q = paginationSchema.parse({ page: "2", limit: "10" });
    expect(toSkipTake(q)).toEqual({ skip: 10, take: 10 });
    expect(sliceForPage(items, q)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });
  it("limit excessive plafonnée au maximum", () => {
    expect(paginationSchema.parse({ limit: "100000" }).limit).toBe(MAX_LIMIT);
  });
  it("refuse page 0, limit 0 et valeurs non numériques", () => {
    expect(paginationSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: "abc" }).success).toBe(false);
  });
  it("tri : liste blanche avec repli", () => {
    expect(resolveSort("name", ["name", "createdAt"] as const, "createdAt")).toBe("name");
    expect(resolveSort("passwordHash", ["name", "createdAt"] as const, "createdAt")).toBe("createdAt");
  });
});
