import { describe, expect, it, vi } from "vitest";
import { AppError } from "../../shared/errors";
import { createOrganizationService } from "./organization.service";

function setup(overrides: Record<string, unknown> = {}, active = { DEPARTMENT: 0, POSITION: 0, USER: 0 }) {
  const repository = {
    findDepartment: vi.fn().mockResolvedValue({ id: "d1", name: "IT" }),
    findDepartmentByName: vi.fn().mockResolvedValue(null),
    createDepartment: vi.fn().mockResolvedValue({ id: "d1", name: "IT" }),
    updateDepartment: vi.fn().mockResolvedValue({ id: "d1", name: "IT2" }),
    deleteDepartment: vi.fn().mockResolvedValue({}),
    positionIdsOfDepartment: vi.fn().mockResolvedValue(["p1", "p2"]),
    findPosition: vi.fn().mockResolvedValue({ id: "p1", name: "Dev", departmentId: "d1" }),
    findPositionByName: vi.fn().mockResolvedValue(null),
    createPosition: vi.fn().mockResolvedValue({ id: "p1" }),
    updatePosition: vi.fn().mockResolvedValue({ id: "p1" }),
    deletePosition: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const checker = {
    countActiveForAssignees: vi.fn(async (kind: "USER" | "DEPARTMENT" | "POSITION") => active[kind]),
    countActiveForEquipment: vi.fn().mockResolvedValue(0),
  };
  const service = createOrganizationService({ repository: repository as never, audit, activeAssignments: checker });
  return { service, repository, audit, checker };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as AppError).code;
  }
  return null;
};

describe("départements", () => {
  it("refuse un nom en doublon (409 DEPARTMENT_ALREADY_EXISTS) sans rien créer", async () => {
    const { service, repository } = setup({ findDepartmentByName: vi.fn().mockResolvedValue({ id: "autre" }) });
    expect(await code(service.createDepartment({ name: "IT" }, "u1"))).toBe("DEPARTMENT_ALREADY_EXISTS");
    expect(repository.createDepartment).not.toHaveBeenCalled();
  });

  it("convertit une violation d'unicité concurrente en conflit", async () => {
    const { service } = setup({ createDepartment: vi.fn().mockRejectedValue({ code: "P2002" }) });
    expect(await code(service.createDepartment({ name: "IT" }, "u1"))).toBe("DEPARTMENT_ALREADY_EXISTS");
  });

  it("crée et consigne l'audit", async () => {
    const { service, audit } = setup();
    await service.createDepartment({ name: "IT" }, "u1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "DEPARTMENT_CREATED", actorId: "u1" }));
  });

  it("404 sur un département inconnu", async () => {
    const { service } = setup({ findDepartment: vi.fn().mockResolvedValue(null) });
    expect(await code(service.getDepartment("x"))).toBe("DEPARTMENT_NOT_FOUND");
  });

  it("renommer vers le nom d'un autre département est refusé, garder son propre nom est permis", async () => {
    const other = setup({ findDepartmentByName: vi.fn().mockResolvedValue({ id: "autre" }) });
    expect(await code(other.service.updateDepartment("d1", { name: "RH" }, "u1"))).toBe("DEPARTMENT_ALREADY_EXISTS");
    const self = setup({ findDepartmentByName: vi.fn().mockResolvedValue({ id: "d1" }) });
    expect(await code(self.service.updateDepartment("d1", { name: "IT" }, "u1"))).toBeNull();
  });
});

describe("postes", () => {
  it("même nom dans deux départements : autorisé", async () => {
    const { service, repository } = setup({
      findDepartment: vi.fn().mockResolvedValue({ id: "d2" }),
      findPositionByName: vi.fn().mockResolvedValue(null),
    });
    await service.createPosition({ name: "Responsable", departmentId: "d2" }, "u1");
    expect(repository.createPosition).toHaveBeenCalled();
  });

  it("nom en doublon dans le même département : 409 POSITION_ALREADY_EXISTS", async () => {
    const { service } = setup({ findPositionByName: vi.fn().mockResolvedValue({ id: "p9" }) });
    expect(await code(service.createPosition({ name: "Dev", departmentId: "d1" }, "u1"))).toBe("POSITION_ALREADY_EXISTS");
  });

  it("département inconnu : 404", async () => {
    const { service } = setup({ findDepartment: vi.fn().mockResolvedValue(null) });
    expect(await code(service.createPosition({ name: "Dev", departmentId: "x" }, "u1"))).toBe("DEPARTMENT_NOT_FOUND");
  });
});

describe("rattachement poste / département", () => {
  it("accepte un poste du bon département", async () => {
    const { service } = setup();
    await expect(service.assertPlacement("d1", "p1")).resolves.toBeUndefined();
  });

  it("refuse un poste d'un autre département avec VALIDATION_ERROR", async () => {
    const { service } = setup({ findPosition: vi.fn().mockResolvedValue({ id: "p1", departmentId: "d2" }) });
    expect(await code(service.assertPlacement("d1", "p1"))).toBe("VALIDATION_ERROR");
  });

  it("refuse un poste sans département", async () => {
    const { service } = setup();
    expect(await code(service.assertPlacement(null, "p1"))).toBe("VALIDATION_ERROR");
  });

  it("n'exige rien sans département ni poste", async () => {
    const { service } = setup();
    await expect(service.assertPlacement(undefined, undefined)).resolves.toBeUndefined();
  });
});

describe("suppressions avec vérificateur d'affectations actives", () => {
  it("refuse un département auquel un équipement est affecté", async () => {
    const { service, repository } = setup({}, { DEPARTMENT: 1, POSITION: 0, USER: 0 });
    expect(await code(service.deleteDepartment("d1", "u1"))).toBe("DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS");
    expect(repository.deleteDepartment).not.toHaveBeenCalled();
  });

  it("refuse un département dont un poste porte une affectation active", async () => {
    const { service, repository } = setup({}, { DEPARTMENT: 0, POSITION: 2, USER: 0 });
    expect(await code(service.deleteDepartment("d1", "u1"))).toBe("DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS");
    expect(repository.deleteDepartment).not.toHaveBeenCalled();
  });

  it("supprime un département sans affectation active et consigne l'audit", async () => {
    const { service, repository, audit, checker } = setup();
    await service.deleteDepartment("d1", "u1");
    expect(checker.countActiveForAssignees).toHaveBeenCalledWith("POSITION", ["p1", "p2"]);
    expect(repository.deleteDepartment).toHaveBeenCalledWith("d1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "DEPARTMENT_DELETED" }));
  });

  it("refuse un poste auquel un équipement est affecté", async () => {
    const { service, repository } = setup({}, { DEPARTMENT: 0, POSITION: 1, USER: 0 });
    expect(await code(service.deletePosition("p1", "u1"))).toBe("POSITION_HAS_ACTIVE_ASSIGNMENTS");
    expect(repository.deletePosition).not.toHaveBeenCalled();
  });

  it("supprime un poste sans affectation active", async () => {
    const { service, repository } = setup();
    await service.deletePosition("p1", "u1");
    expect(repository.deletePosition).toHaveBeenCalledWith("p1");
  });
});
