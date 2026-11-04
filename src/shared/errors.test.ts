import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError, createErrorHandler, notFoundHandler } from "./errors";
import { validate } from "./validate";

function makeApp() {
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const app = express();
  app.use(express.json());
  app.post("/items", validate({ body: z.object({ name: z.string().min(2) }) }), (req, res) => {
    res.status(201).json({ success: true, data: req.body });
  });
  app.get("/boom", () => {
    throw new Error("secret technique: password=abc");
  });
  app.get("/conflict", () => {
    throw new AppError("DUPLICATE", 409, "Déjà existant");
  });
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return { app, logger };
}

describe("gestion des erreurs", () => {
  it("404 ROUTE_NOT_FOUND pour une route inconnue", async () => {
    const res = await request(makeApp().app).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: "ROUTE_NOT_FOUND", message: expect.any(String) } });
  });

  it("500 INTERNAL_ERROR opaque, détail uniquement dans les journaux", async () => {
    const { app, logger } = makeApp();
    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("secret technique");
    expect(logger.error).toHaveBeenCalled();
  });

  it("AppError rendue avec son code et son statut", async () => {
    const res = await request(makeApp().app).get("/conflict");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DUPLICATE");
  });

  it("400 VALIDATION_ERROR avec les champs en cause", async () => {
    const res = await request(makeApp().app).post("/items").send({ name: "a" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe("body.name");
  });

  it("201 quand la validation passe", async () => {
    const res = await request(makeApp().app).post("/items").send({ name: "ok" });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it("400 VALIDATION_ERROR sur JSON mal formé", async () => {
    const res = await request(makeApp().app)
      .post("/items")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
