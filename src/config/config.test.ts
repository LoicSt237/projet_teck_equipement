import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./index";

const base = { DATABASE_URL: "postgresql://u:p@localhost:5432/db", JWT_SECRET: "x".repeat(32) };

describe("loadConfig", () => {
  it("échoue en nommant JWT_SECRET quand il est absent", () => {
    expect(() => loadConfig({ DATABASE_URL: base.DATABASE_URL })).toThrowError(/JWT_SECRET/);
  });
  it("échoue en nommant DATABASE_URL quand elle est absente", () => {
    try {
      loadConfig({ JWT_SECRET: base.JWT_SECRET });
      throw new Error("aurait dû échouer");
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).variables).toContain("DATABASE_URL");
    }
  });
  it("applique les valeurs par défaut non sensibles", () => {
    const c = loadConfig(base);
    expect(c.PORT).toBe(3000);
    expect(c.NODE_ENV).toBe("development");
  });
  it("avec STORAGE_DRIVER=s3, nomme les variables S3 manquantes", () => {
    expect(() => loadConfig({ ...base, STORAGE_DRIVER: "s3" })).toThrowError(/S3_BUCKET/);
    const ok = loadConfig({
      ...base,
      STORAGE_DRIVER: "s3",
      S3_BUCKET: "b",
      S3_ACCESS_KEY_ID: "k",
      S3_SECRET_ACCESS_KEY: "s",
      S3_PUBLIC_BASE_URL: "https://cdn.example.com",
    });
    expect(ok.STORAGE_DRIVER).toBe("s3");
  });
  it("exige CORS_ORIGIN en production et refuse *", () => {
    const prod = { ...base, NODE_ENV: "production" };
    expect(() => loadConfig(prod)).toThrowError(/CORS_ORIGIN/);
    expect(() => loadConfig({ ...prod, CORS_ORIGIN: "*" })).toThrowError(/CORS_ORIGIN/);
    expect(loadConfig({ ...prod, CORS_ORIGIN: "https://app.example.com" }).CORS_ORIGIN).toBe("https://app.example.com");
  });
});
