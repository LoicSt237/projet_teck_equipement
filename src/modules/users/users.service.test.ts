import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../shared/auth/middleware";
import type { AppError } from "../../shared/errors";
import { createUsersService } from "./users.service";

const admin: AuthUser = { id: "admin-1", role: "ADMIN" };
const base = {
  id: "u1",
  email: "a@b.c",
  role: "EMPLOYE",
  isActive: true,
  firstName: "A",
  lastName: "B",
  phone: null,
  country: null,
  avatarKey: null,
  departmentId: null,
  positionId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  department: null,
  position: null,
};

function setup(user: Record<string, unknown> = {}, opts: { otherAdmins?: number; activeAssignments?: number } = {}) {
  const target = { ...base, ...user };
  const section = {
    countOtherActiveAdmins: vi.fn().mockResolvedValue(opts.otherAdmins ?? 1),
    update: vi.fn().mockImplementation(async (_id: string, data: object) => ({ ...target, ...data })),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const repository = {
    list: vi.fn().mockResolvedValue({ items: [target], total: 1 }),
    findById: vi.fn().mockResolvedValue(target),
    findWithCredentialsByEmail: vi.fn(),
    findWithCredentialsById: vi.fn(),
    emailExists: vi.fn().mockResolvedValue(false),
    create: vi.fn().mockImplementation(async (data: object) => ({ ...base, id: "new", ...data })),
    update: vi.fn().mockImplementation(async (_id: string, data: object) => ({ ...target, ...data })),
    remove: vi.fn().mockResolvedValue(undefined),
    withAdminLock: vi.fn().mockImplementation((fn: (s: typeof section) => unknown) => fn(section)),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const organization = { assertPlacement: vi.fn().mockResolvedValue(undefined) };
  const sessions = { revokeAllForUser: vi.fn().mockResolvedValue(undefined) };
  const activeAssignments = {
    countActiveForAssignees: vi.fn().mockResolvedValue(opts.activeAssignments ?? 0),
    countActiveForEquipment: vi.fn().mockResolvedValue(0),
  };
  const storage = {
    save: vi.fn().mockResolvedValue("avatars/new.png"),
    url: (key: string) => `http://files/${key}`,
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const service = createUsersService({
    repository: repository as never,
    audit,
    organization,
    activeAssignments,
    sessions,
    storage,
    bcryptRounds: 4,
  });
  return { service, repository, section, audit, organization, sessions, storage };
}

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as AppError).code;
  }
  return null;
};

describe("création par un administrateur", () => {
  const input = { email: "New@Example.com", password: "Secret!2024", firstName: "N", lastName: "U", role: "AUDITEUR" as const };

  it("crée un utilisateur actif avec le rôle demandé, e-mail en minuscules, mot de passe haché", async () => {
    const { service, repository } = setup();
    const created = await service.create(input, admin);
    const data = repository.create.mock.calls[0]?.[0];
    expect(data.email).toBe("new@example.com");
    expect(data.role).toBe("AUDITEUR");
    expect(data.passwordHash).not.toBe("Secret!2024");
    expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(created).not.toHaveProperty("passwordHash");
  });

  it("refuse un e-mail déjà utilisé", async () => {
    const { service, repository } = setup();
    repository.emailExists.mockResolvedValue(true);
    expect(await codeOf(service.create(input, admin))).toBe("EMAIL_ALREADY_USED");
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("vérifie la cohérence poste / département avant d'enregistrer", async () => {
    const { service, repository, organization } = setup();
    organization.assertPlacement.mockRejectedValue(Object.assign(new Error("x"), { code: "VALIDATION_ERROR" }));
    expect(await codeOf(service.create({ ...input, departmentId: "d1", positionId: "p-autre" }, admin))).toBe("VALIDATION_ERROR");
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("consigne l'audit sans mot de passe", async () => {
    const { service, audit } = setup();
    await service.create(input, admin);
    const entry = audit.record.mock.calls[0]?.[0];
    expect(entry.action).toBe("USER_CREATED");
    expect(JSON.stringify(entry)).not.toContain("Secret!2024");
  });
});

describe("inscription publique", () => {
  it("force le rôle EMPLOYE même si un rôle ADMIN est transmis", async () => {
    const { service, repository } = setup();
    await service.registerEmployee({ email: "x@y.z", password: "Secret!2024", firstName: "X", lastName: "Y", role: "ADMIN" } as never);
    expect(repository.create.mock.calls[0]?.[0].role).toBe("EMPLOYE");
  });

  it("refuse un e-mail déjà utilisé", async () => {
    const { service, repository } = setup();
    repository.emailExists.mockResolvedValue(true);
    expect(await codeOf(service.registerEmployee({ email: "x@y.z", password: "Secret!2024", firstName: "X", lastName: "Y" }))).toBe(
      "EMAIL_ALREADY_USED",
    );
  });
});

describe("profil et avatar", () => {
  it("un utilisateur modifie son propre téléphone", async () => {
    const { service, repository } = setup();
    await service.updateProfile("u1", { phone: "0600000000" }, { id: "u1", role: "EMPLOYE" });
    expect(repository.update).toHaveBeenCalledWith("u1", { phone: "0600000000" });
  });

  it("un non-administrateur ne peut pas changer son département ou son poste", async () => {
    const { service, repository } = setup();
    expect(await codeOf(service.updateProfile("u1", { departmentId: "d1" }, { id: "u1", role: "EMPLOYE" }))).toBe("FORBIDDEN");
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("changer de département sans préciser de poste détache l'ancien poste", async () => {
    const { service, repository, organization } = setup({ departmentId: "d1", positionId: "p1" });
    await service.updateProfile("u1", { departmentId: "d2" }, admin);
    expect(organization.assertPlacement).toHaveBeenCalledWith("d2", null);
    expect(repository.update.mock.calls[0]?.[1]).toMatchObject({ departmentId: "d2", positionId: null });
  });

  it("l'avatar est exposé par URL et l'ancien fichier est supprimé", async () => {
    const { service, storage } = setup({ avatarKey: "avatars/old.png" });
    const result = await service.setAvatar("u1", { buffer: Buffer.from("x"), contentType: "image/png", extension: "png" }, admin);
    expect(storage.save).toHaveBeenCalledWith(expect.objectContaining({ folder: "avatars", extension: "png" }));
    expect(storage.delete).toHaveBeenCalledWith("avatars/old.png");
    expect(result.avatarUrl).toBe("http://files/avatars/new.png");
    expect(result).not.toHaveProperty("avatarKey");
  });
});

describe("rôle", () => {
  it("change le rôle et consigne l'ancien et le nouveau", async () => {
    const { service, audit } = setup();
    await service.changeRole("u1", "RESPONSABLE", admin);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "USER_ROLE_CHANGED", entityId: "u1", actorId: "admin-1", metadata: { from: "EMPLOYE", to: "RESPONSABLE" } }),
    );
  });

  it("refuse de rétrograder le dernier administrateur actif", async () => {
    const { service, section } = setup({ role: "ADMIN" }, { otherAdmins: 0 });
    expect(await codeOf(service.changeRole("u1", "EMPLOYE", admin))).toBe("LAST_ADMIN_PROTECTED");
    expect(section.update).not.toHaveBeenCalled();
  });

  it("autorise la rétrogradation d'un administrateur quand il en reste un autre", async () => {
    const { service, section } = setup({ role: "ADMIN" }, { otherAdmins: 1 });
    await service.changeRole("u1", "EMPLOYE", admin);
    expect(section.update).toHaveBeenCalledWith("u1", { role: "EMPLOYE" });
  });
});

describe("désactivation et réactivation", () => {
  it("désactive et révoque toutes les sessions de l'utilisateur", async () => {
    const { service, sessions, repository } = setup();
    await service.deactivate("u1", admin);
    expect(repository.update).toHaveBeenCalledWith("u1", { isActive: false });
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith("u1");
  });

  it("refuse de désactiver le dernier administrateur actif, sans révoquer de session", async () => {
    const { service, sessions } = setup({ role: "ADMIN" }, { otherAdmins: 0 });
    expect(await codeOf(service.deactivate("u1", admin))).toBe("LAST_ADMIN_PROTECTED");
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
  });

  it("désactiver un compte déjà désactivé ne fait rien", async () => {
    const { service, repository } = setup({ isActive: false });
    await service.deactivate("u1", admin);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("réactive un compte désactivé", async () => {
    const { service, repository, audit } = setup({ isActive: false });
    await service.reactivate("u1", admin);
    expect(repository.update).toHaveBeenCalledWith("u1", { isActive: true });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "USER_REACTIVATED" }));
  });
});

describe("suppression", () => {
  it("refuse la suppression d'un utilisateur détenant des affectations actives", async () => {
    const { service, repository } = setup({}, { activeAssignments: 2 });
    expect(await codeOf(service.remove("u1", admin))).toBe("USER_HAS_ACTIVE_ASSIGNMENTS");
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it("refuse de supprimer le dernier administrateur actif", async () => {
    const { service, section } = setup({ role: "ADMIN" }, { otherAdmins: 0 });
    expect(await codeOf(service.remove("u1", admin))).toBe("LAST_ADMIN_PROTECTED");
    expect(section.remove).not.toHaveBeenCalled();
  });

  it("supprime un utilisateur sans affectation", async () => {
    const { service, repository, audit } = setup();
    await service.remove("u1", admin);
    expect(repository.remove).toHaveBeenCalledWith("u1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "USER_DELETED" }));
  });

  it("explique qu'il faut désactiver un utilisateur présent dans l'historique", async () => {
    const { service, repository } = setup();
    repository.remove.mockRejectedValue({ code: "P2003" });
    expect(await codeOf(service.remove("u1", admin))).toBe("USER_HAS_HISTORY");
  });
});

describe("consultation", () => {
  it("404 sur un utilisateur inconnu", async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(null);
    expect(await codeOf(service.get("x"))).toBe("USER_NOT_FOUND");
  });

  it("la liste ne contient jamais de hachage", async () => {
    const { service } = setup();
    const { items } = await service.list({ page: 1, limit: 20, sortBy: "lastName", sortOrder: "asc" });
    expect(JSON.stringify(items)).not.toMatch(/passwordHash/);
  });
});
