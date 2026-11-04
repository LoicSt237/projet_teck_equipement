import bcrypt from "bcrypt";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AppError } from "../../shared/errors";
import { createAuthService } from "./auth.service";
import { createTokenService, hashToken } from "./auth.tokens";

const tokens = createTokenService({ JWT_SECRET: "s".repeat(32), ACCESS_TOKEN_TTL: "15m", REFRESH_TOKEN_TTL_DAYS: 30 });
let goodHash: string;
beforeAll(async () => {
  goodHash = await bcrypt.hash("Secret!2024", 4);
});

const publicUser = (extra: object = {}) => ({
  id: "u1", email: "a@b.c", role: "EMPLOYE", isActive: true, firstName: "A", lastName: "B", ...extra,
});

function setup(creds: Record<string, unknown> | null, stored: Record<string, unknown> | null = null) {
  const repository = {
    createRefreshToken: vi.fn().mockResolvedValue({}),
    findRefreshToken: vi.fn().mockResolvedValue(stored),
    revokeByHash: vi.fn().mockResolvedValue(undefined),
    revokeAllForUser: vi.fn().mockResolvedValue(undefined),
  };
  const users = {
    registerEmployee: vi.fn().mockImplementation(async (i: { email: string }) => publicUser({ email: i.email, role: "EMPLOYE" })),
    findCredentialsByEmail: vi.fn().mockResolvedValue(creds),
    findCredentialsById: vi.fn().mockResolvedValue(creds),
    get: vi.fn().mockResolvedValue(publicUser()),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const service = createAuthService({ repository: repository as never, tokens, users: users as never, audit, bcryptRounds: 4, accessTokenTtl: "15m" });
  return { service, repository, users, audit };
}

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const err = e as AppError;
    return { status: err.status, code: err.code, message: err.message };
  }
  return null;
};

const account = (extra: object = {}) => publicUser({ passwordHash: goodHash, ...extra });

describe("connexion", () => {
  it("réussit avec des identifiants valides : jeton d'accès, jeton de rafraîchissement et profil", async () => {
    const { service, repository } = setup(account());
    const result = await service.login({ email: "a@b.c", password: "Secret!2024" });
    expect(tokens.verifyAccessToken(result.accessToken)).toMatchObject({ id: "u1", role: "EMPLOYE" });
    expect(result.refreshToken.length).toBeGreaterThan(40);
    expect(result.user).toMatchObject({ id: "u1" });
    expect(JSON.stringify(result)).not.toMatch(/passwordHash/);
    // Seule l'empreinte du jeton est stockée.
    const saved = repository.createRefreshToken.mock.calls[0]?.[0];
    expect(saved.tokenHash).toBe(hashToken(result.refreshToken));
    expect(JSON.stringify(saved)).not.toContain(result.refreshToken);
  });

  it("renvoie exactement la même réponse pour e-mail inconnu, mauvais mot de passe et compte désactivé", async () => {
    const unknown = await failure(setup(null).service.login({ email: "x@y.z", password: "Secret!2024" }));
    const wrong = await failure(setup(account()).service.login({ email: "a@b.c", password: "mauvais" }));
    const disabled = await failure(setup(account({ isActive: false })).service.login({ email: "a@b.c", password: "Secret!2024" }));
    expect(unknown).toEqual({ status: 401, code: "INVALID_CREDENTIALS", message: expect.any(String) });
    expect(wrong).toEqual(unknown);
    expect(disabled).toEqual(unknown);
  });

  it("consigne l'échec d'audit sans jamais y mettre le mot de passe", async () => {
    const { service, audit } = setup(account());
    await failure(service.login({ email: "a@b.c", password: "MotDePasseSecret" }));
    const entry = audit.record.mock.calls[0]?.[0];
    expect(entry.action).toBe("LOGIN_FAILED");
    expect(JSON.stringify(entry)).not.toContain("MotDePasseSecret");
  });

  it("ne crée aucune session lors d'un échec", async () => {
    const { service, repository } = setup(account({ isActive: false }));
    await failure(service.login({ email: "a@b.c", password: "Secret!2024" }));
    expect(repository.createRefreshToken).not.toHaveBeenCalled();
  });
});

describe("inscription", () => {
  it("délègue à registerEmployee (rôle EMPLOYE forcé) et consigne l'audit", async () => {
    const { service, users, audit } = setup(null);
    // Même si un rôle est glissé dans l'objet, seuls les champs connus sont transmis.
    const user = await service.register({ email: "n@e.w", password: "Secret!2024", firstName: "N", lastName: "E", role: "ADMIN" } as never);
    expect(users.registerEmployee).toHaveBeenCalledTimes(1);
    expect(user.role).toBe("EMPLOYE");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "USER_REGISTERED" }));
  });
});

describe("rafraîchissement", () => {
  const live = { userId: "u1", revokedAt: null, expiresAt: new Date(Date.now() + 60_000) };

  it("délivre un nouveau jeton d'accès pour un jeton valide d'un compte actif", async () => {
    const { service } = setup(account(), live);
    const result = await service.refresh("un-jeton-de-rafraichissement-valide");
    expect(tokens.verifyAccessToken(result.accessToken)).toMatchObject({ id: "u1" });
  });

  it("le nouveau jeton porte le rôle actuel de l'utilisateur", async () => {
    const { service, users } = setup(account(), live);
    users.get.mockResolvedValue(publicUser({ role: "RESPONSABLE" }));
    const result = await service.refresh("un-jeton-de-rafraichissement-valide");
    expect(tokens.verifyAccessToken(result.accessToken)?.role).toBe("RESPONSABLE");
  });

  it.each([
    ["inconnu", null],
    ["révoqué", { ...live, revokedAt: new Date() }],
    ["expiré", { ...live, expiresAt: new Date(Date.now() - 1000) }],
  ])("refuse un jeton %s avec 401", async (_label, stored) => {
    const { service } = setup(account(), stored);
    expect(await failure(service.refresh("un-jeton-de-rafraichissement-valide"))).toMatchObject({ status: 401, code: "INVALID_REFRESH_TOKEN" });
  });

  it("refuse le rafraîchissement d'un compte désactivé", async () => {
    const { service, users } = setup(account(), live);
    users.get.mockResolvedValue(publicUser({ isActive: false }));
    expect(await failure(service.refresh("un-jeton-de-rafraichissement-valide"))).toMatchObject({ status: 401 });
  });
});

describe("déconnexion et révocation", () => {
  it("révoque le jeton transmis par son empreinte", async () => {
    const { service, repository } = setup(account());
    await service.logout("mon-jeton");
    expect(repository.revokeByHash).toHaveBeenCalledWith(hashToken("mon-jeton"));
  });

  it("expose la révocation de toutes les sessions d'un utilisateur à `users`", async () => {
    const { service, repository } = setup(account());
    await service.sessionRevoker.revokeAllForUser("u1");
    expect(repository.revokeAllForUser).toHaveBeenCalledWith("u1");
  });
});

describe("vérification du mot de passe", () => {
  it("valid=true pour le bon mot de passe, valid=false sinon, sans autre information", async () => {
    const { service } = setup(account());
    expect(await service.verifyCurrentPassword("u1", "Secret!2024")).toEqual({ valid: true });
    expect(await service.verifyCurrentPassword("u1", "faux")).toEqual({ valid: false });
  });
});

describe("jetons d'accès", () => {
  it("rejette un jeton falsifié, signé avec un autre secret, ou absurde", () => {
    const other = createTokenService({ JWT_SECRET: "x".repeat(32), ACCESS_TOKEN_TTL: "15m", REFRESH_TOKEN_TTL_DAYS: 1 });
    const forged = other.signAccessToken({ id: "u1", role: "ADMIN", email: "a@b.c" });
    expect(tokens.verifyAccessToken(forged)).toBeNull();
    expect(tokens.verifyAccessToken("n'importe quoi")).toBeNull();
    expect(tokens.verifyAccessToken("")).toBeNull();
  });

  it("rejette un jeton expiré", () => {
    const short = createTokenService({ JWT_SECRET: "s".repeat(32), ACCESS_TOKEN_TTL: "-10s", REFRESH_TOKEN_TTL_DAYS: 1 });
    expect(tokens.verifyAccessToken(short.signAccessToken({ id: "u1", role: "ADMIN", email: "a@b.c" }))).toBeNull();
  });

  it("rejette un jeton portant un rôle inconnu", () => {
    const sign = createTokenService({ JWT_SECRET: "s".repeat(32), ACCESS_TOKEN_TTL: "15m", REFRESH_TOKEN_TTL_DAYS: 1 });
    const token = sign.signAccessToken({ id: "u1", role: "SUPERUSER" as never, email: "a@b.c" });
    expect(tokens.verifyAccessToken(token)).toBeNull();
  });
});
