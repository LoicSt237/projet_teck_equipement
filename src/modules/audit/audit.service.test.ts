import { describe, expect, it, vi } from "vitest";
import { createAuditService } from "./audit.service";

const logger = () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() });

describe("audit.record", () => {
  it("écrit l'entrée via le repository", async () => {
    const repo = { create: vi.fn().mockResolvedValue({}) };
    await createAuditService(repo as never, logger()).record({ action: "EQUIPMENT_CREATED", module: "equipment", entityId: "e1" });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ action: "EQUIPMENT_CREATED", entityId: "e1" }));
  });

  it("ne rejette jamais quand l'écriture échoue, et journalise l'erreur", async () => {
    const repo = { create: vi.fn().mockRejectedValue(new Error("base indisponible")) };
    const log = logger();
    await expect(createAuditService(repo as never, log).record({ action: "X", module: "m" })).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalled();
  });

  it("retire des métadonnées tout champ mot de passe, jeton ou hachage, même imbriqué", async () => {
    const repo = { create: vi.fn().mockResolvedValue({}) };
    await createAuditService(repo as never, logger()).record({
      action: "LOGIN_FAILED",
      module: "auth",
      metadata: { email: "a@b.c", password: "secret", nested: { refreshToken: "t", passwordHash: "h", keep: 1 } },
    });
    const saved = repo.create.mock.calls[0]?.[0].metadata;
    expect(saved).toEqual({ email: "a@b.c", nested: { keep: 1 } });
  });
});
