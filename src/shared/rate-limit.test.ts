import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createLimiters } from "./rate-limit";

const cfg = { RATE_LIMIT_GLOBAL: 100, RATE_LIMIT_AUTH: 3, RATE_LIMIT_PUBLIC: 5, RATE_LIMIT_WINDOW_MS: 60_000 };

function makeApp(trustProxy: number | boolean = false) {
  const limiters = createLimiters(cfg);
  const app = express();
  app.set("trust proxy", trustProxy);
  app.use(limiters.global);
  app.post("/auth/login", limiters.auth, (_req, res) => {
    res.json({ success: true });
  });
  return app;
}

describe("limitation de débit", () => {
  it("renvoie 429 RATE_LIMITED au-delà de la limite d'authentification", async () => {
    const app = makeApp();
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post("/auth/login")).status).toBe(200);
    }
    const res = await request(app).post("/auth/login");
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ success: false, error: { code: "RATE_LIMITED", message: expect.any(String) } });
  });

  it("derrière un proxy de confiance, les compteurs sont par IP cliente réelle", async () => {
    const app = makeApp(1);
    for (let i = 0; i < 3; i++) {
      await request(app).post("/auth/login").set("X-Forwarded-For", "203.0.113.1");
    }
    expect((await request(app).post("/auth/login").set("X-Forwarded-For", "203.0.113.1")).status).toBe(429);
    expect((await request(app).post("/auth/login").set("X-Forwarded-For", "203.0.113.2")).status).toBe(200);
  });
});
