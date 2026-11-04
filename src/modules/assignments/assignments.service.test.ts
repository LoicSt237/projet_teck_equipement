import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { createAssignmentsService } from "./assignments.service";

const actor: AuthUser = { id: "mgr-1", role: "RESPONSABLE" };
const UUID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";

const eq = (id: string, status = "AVAILABLE") => ({ id, name: `Matériel ${id}`, serialNumber: `SN-${id}`, status });
const assignmentRow = (extra: Record<string, unknown> = {}) => ({
  id: "a1",
  equipmentId: "e1",
  assigneeType: "USER",
  assigneeId: "u1",
  status: "ACTIVE",
  expectedReturnAt: null,
  returnRecord: null,
  ...extra,
});

function setup(opts: { equipment?: ReturnType<typeof eq>[]; claimed?: number; assignment?: Record<string, unknown> | null } = {}) {
  const tx = { tx: true };
  const db = { $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const found = opts.equipment ?? [eq("e1")];
  const repository = {
    createMany: vi.fn().mockImplementation(async (rows: Record<string, unknown>[]) => rows.map((r, i) => ({ id: `new-${i}`, ...r }))),
    findById: vi.fn().mockResolvedValue(opts.assignment === undefined ? assignmentRow() : opts.assignment),
    endActive: vi.fn().mockResolvedValue(1),
    createReturn: vi.fn().mockResolvedValue({}),
    createTransfer: vi.fn().mockResolvedValue({}),
    list: vi.fn().mockResolvedValue({ items: [assignmentRow()], total: 1 }),
    listActive: vi.fn().mockResolvedValue([assignmentRow()]),
    activeForEquipments: vi.fn().mockResolvedValue([assignmentRow()]),
  };
  const equipment = {
    statusPort: {
      findByIds: vi.fn().mockResolvedValue(found),
      setStatus: vi.fn().mockResolvedValue(undefined),
      claimAvailable: vi.fn().mockResolvedValue(opts.claimed ?? found.length),
    },
  };
  const users = {
    get: vi.fn().mockResolvedValue({ id: "u1", isActive: true }),
    displayNames: vi.fn().mockResolvedValue(new Map([["u1", "Awa Diallo"]])),
  };
  const organization = {
    getDepartment: vi.fn().mockResolvedValue({ id: "d1", isActive: true }),
    getPosition: vi.fn().mockResolvedValue({ id: "p1" }),
    departmentNames: vi.fn().mockResolvedValue(new Map([["d1", "IT"]])),
    positionNames: vi.fn().mockResolvedValue(new Map()),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const service = createAssignmentsService({
    db: db as never,
    repository: repository as never,
    equipment: equipment as never,
    users: users as never,
    organization: organization as never,
    audit,
  });
  return { service, db, tx, repository, equipment, users, organization, audit };
}

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const err = e as AppError;
    return { status: err.status, code: err.code, details: err.details as { refused?: { equipmentId: string; code: string }[] } | undefined };
  }
  return null;
};

const toUser = { assigneeType: "USER" as const, assigneeId: "u1" };

describe("affectation unitaire", () => {
  it("crée une affectation ACTIVE et réserve l'équipement dans la même transaction", async () => {
    const { service, db, equipment, repository, tx } = setup();
    const created = await service.create({ equipmentId: "e1", ...toUser }, actor);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(equipment.statusPort.claimAvailable).toHaveBeenCalledWith(["e1"], tx);
    expect(repository.createMany).toHaveBeenCalledWith([expect.objectContaining({ equipmentId: "e1", status: "ACTIVE", assignedById: "mgr-1" })], tx);
    expect(created).toMatchObject({ equipmentName: "Matériel e1", assigneeName: "Awa Diallo" });
  });

  it("affecte à un département existant", async () => {
    const { service, repository } = setup();
    await service.create({ equipmentId: "e1", assigneeType: "DEPARTMENT", assigneeId: "d1" }, actor);
    expect(repository.createMany.mock.calls[0]?.[0][0]).toMatchObject({ assigneeType: "DEPARTMENT", assigneeId: "d1" });
  });

  it("refuse un équipement déjà affecté avec EQUIPMENT_NOT_AVAILABLE", async () => {
    const { service, repository, equipment } = setup({ equipment: [eq("e1", "ASSIGNED")] });
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 409, code: "EQUIPMENT_NOT_AVAILABLE" });
    expect(equipment.statusPort.claimAvailable).not.toHaveBeenCalled();
    expect(repository.createMany).not.toHaveBeenCalled();
  });

  it("refuse un équipement en maintenance, retiré ou à compléter", async () => {
    for (const status of ["IN_MAINTENANCE", "RETIRED", "A_COMPLETER"]) {
      const { service } = setup({ equipment: [eq("e1", status)] });
      expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ code: "EQUIPMENT_NOT_AVAILABLE" });
    }
  });

  it("404 pour un équipement inexistant", async () => {
    const { service } = setup({ equipment: [] });
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 404, code: "EQUIPMENT_NOT_FOUND" });
  });

  it("refuse un bénéficiaire inexistant sans toucher à l'équipement", async () => {
    const { service, users, equipment, db } = setup();
    users.get.mockRejectedValue(AppError.notFound("USER_NOT_FOUND", "x"));
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 404, code: "BENEFICIARY_NOT_FOUND" });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(equipment.statusPort.claimAvailable).not.toHaveBeenCalled();
  });

  it("refuse un bénéficiaire inactif", async () => {
    const { service, users } = setup();
    users.get.mockResolvedValue({ id: "u1", isActive: false });
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 409, code: "BENEFICIARY_INACTIVE" });
  });

  it("refuse un département inactif", async () => {
    const { service, organization } = setup();
    organization.getDepartment.mockResolvedValue({ id: "d1", isActive: false });
    expect(await failure(service.create({ equipmentId: "e1", assigneeType: "DEPARTMENT", assigneeId: "d1" }, actor))).toMatchObject({ code: "BENEFICIARY_INACTIVE" });
  });

  it("deux requêtes simultanées : la réservation conditionnelle ne réserve rien pour la seconde", async () => {
    const { service, repository } = setup({ claimed: 0 });
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 409, code: "EQUIPMENT_NOT_AVAILABLE" });
    expect(repository.createMany).not.toHaveBeenCalled();
  });

  it("l'index unique partiel sert de filet : P2002 devient EQUIPMENT_NOT_AVAILABLE", async () => {
    const { service, repository } = setup();
    repository.createMany.mockRejectedValue({ code: "P2002" });
    expect(await failure(service.create({ equipmentId: "e1", ...toUser }, actor))).toMatchObject({ status: 409, code: "EQUIPMENT_NOT_AVAILABLE" });
  });
});

describe("affectation groupée tout ou rien", () => {
  const input = { equipmentIds: ["e1", "e2", "e3"], ...toUser };

  it("lot valide : une affectation par équipement, toutes dans la même transaction", async () => {
    const { service, db, repository } = setup({ equipment: [eq("e1"), eq("e2"), eq("e3")] });
    const result = await service.createBulk(input, actor);
    expect(result.count).toBe(3);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(repository.createMany.mock.calls[0]?.[0]).toHaveLength(3);
  });

  it("lot avec un équipement indisponible : BULK_ASSIGNMENT_REFUSED détaillé, aucune écriture", async () => {
    const { service, repository, equipment } = setup({ equipment: [eq("e1"), eq("e2", "ASSIGNED"), eq("e3")] });
    const error = await failure(service.createBulk(input, actor));
    expect(error).toMatchObject({ status: 409, code: "BULK_ASSIGNMENT_REFUSED" });
    expect(error?.details?.refused).toEqual([expect.objectContaining({ equipmentId: "e2", code: "EQUIPMENT_NOT_AVAILABLE" })]);
    expect(equipment.statusPort.claimAvailable).not.toHaveBeenCalled();
    expect(repository.createMany).not.toHaveBeenCalled();
  });

  it("liste chaque équipement refusé avec sa raison, y compris les inconnus", async () => {
    const { service } = setup({ equipment: [eq("e1", "RETIRED")] });
    const error = await failure(service.createBulk(input, actor));
    expect(error?.details?.refused?.map((r) => `${r.equipmentId}:${r.code}`)).toEqual([
      "e1:EQUIPMENT_NOT_AVAILABLE",
      "e2:EQUIPMENT_NOT_FOUND",
      "e3:EQUIPMENT_NOT_FOUND",
    ]);
  });

  it("dédoublonne les identifiants du lot", async () => {
    const { service, repository } = setup({ equipment: [eq("e1")] });
    await service.createBulk({ equipmentIds: ["e1", "e1"], ...toUser }, actor);
    expect(repository.createMany.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("une seule entrée d'audit ASSIGNMENTS_CREATED mentionnant les cinq équipements", async () => {
    const five = ["e1", "e2", "e3", "e4", "e5"];
    const { service, audit } = setup({ equipment: five.map((id) => eq(id)) });
    await service.createBulk({ equipmentIds: five, ...toUser }, actor);
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ASSIGNMENTS_CREATED", actorId: "mgr-1", metadata: expect.objectContaining({ equipmentIds: five, count: 5 }) }),
    );
  });

  it("pas d'audit lorsque le lot est refusé", async () => {
    const { service, audit } = setup({ equipment: [eq("e1", "ASSIGNED")] });
    await failure(service.createBulk(input, actor));
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe("transfert", () => {
  it("termine l'ancienne affectation, crée la nouvelle et conserve l'enregistrement de transfert", async () => {
    const { service, repository, tx, audit } = setup();
    repository.findById.mockResolvedValueOnce(assignmentRow()).mockResolvedValue(assignmentRow({ id: "new-0", assigneeId: "u2" }));
    const result = await service.transfer("a1", { toUserId: "u2", reason: "Mutation" }, actor);
    expect(repository.endActive).toHaveBeenCalledWith("a1", "TRANSFERRED", tx);
    expect(repository.createMany).toHaveBeenCalledWith([expect.objectContaining({ assigneeId: "u2", status: "ACTIVE" })], tx);
    expect(repository.createTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ fromAssignmentId: "a1", toAssignmentId: "new-0", fromUserId: "u1", toUserId: "u2", reason: "Mutation" }),
      tx,
    );
    expect(result.assigneeId).toBe("u2");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "ASSIGNMENT_TRANSFERRED" }));
  });

  it("l'ordre garantit l'unicité : l'ancienne est terminée avant de créer la nouvelle", async () => {
    const { service, repository } = setup();
    await service.transfer("a1", { toUserId: "u2" }, actor);
    expect(repository.endActive.mock.invocationCallOrder[0]).toBeLessThan(repository.createMany.mock.invocationCallOrder[0]!);
  });

  it.each(["RETURNED", "TRANSFERRED"])("refuse une affectation %s avec ASSIGNMENT_NOT_ACTIVE", async (status) => {
    const { service, repository } = setup({ assignment: assignmentRow({ status }) });
    expect(await failure(service.transfer("a1", { toUserId: "u2" }, actor))).toMatchObject({ status: 409, code: "ASSIGNMENT_NOT_ACTIVE" });
    expect(repository.createMany).not.toHaveBeenCalled();
  });

  it("refuse un destinataire inactif ou inconnu", async () => {
    const { service, users } = setup();
    users.get.mockResolvedValue({ id: "u2", isActive: false });
    expect(await failure(service.transfer("a1", { toUserId: "u2" }, actor))).toMatchObject({ code: "BENEFICIARY_INACTIVE" });
  });

  it("refuse un transfert vers le détenteur actuel", async () => {
    const { service } = setup();
    expect(await failure(service.transfer("a1", { toUserId: "u1" }, actor))).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("404 ASSIGNMENT_NOT_FOUND pour une affectation inconnue", async () => {
    const { service } = setup({ assignment: null });
    expect(await failure(service.transfer("x", { toUserId: "u2" }, actor))).toMatchObject({ status: 404, code: "ASSIGNMENT_NOT_FOUND" });
  });

  it("détecte une course : si l'affectation a été terminée entre-temps, rien n'est créé", async () => {
    const { service, repository } = setup();
    repository.endActive.mockResolvedValue(0);
    expect(await failure(service.transfer("a1", { toUserId: "u2" }, actor))).toMatchObject({ code: "ASSIGNMENT_NOT_ACTIVE" });
    expect(repository.createMany).not.toHaveBeenCalled();
  });

  it("depuis une affectation de département : fromUserId est nul", async () => {
    const { service, repository } = setup({ assignment: assignmentRow({ assigneeType: "DEPARTMENT", assigneeId: "d1" }) });
    await service.transfer("a1", { toUserId: "u2" }, actor);
    expect(repository.createTransfer.mock.calls[0]?.[0].fromUserId).toBeNull();
  });
});

describe("retour", () => {
  it("GOOD : l'équipement redevient AVAILABLE", async () => {
    const { service, equipment, repository, tx } = setup();
    await service.returnEquipment("a1", { condition: "GOOD" }, actor);
    expect(repository.endActive).toHaveBeenCalledWith("a1", "RETURNED", tx);
    expect(equipment.statusPort.setStatus).toHaveBeenCalledWith(["e1"], "AVAILABLE", tx);
    expect(repository.createReturn).toHaveBeenCalledWith(expect.objectContaining({ condition: "GOOD", returnedById: "mgr-1" }), tx);
  });

  it.each(["DAMAGED", "LOST"] as const)("%s : l'équipement passe IN_MAINTENANCE", async (condition) => {
    const { service, equipment } = setup();
    await service.returnEquipment("a1", { condition, notes: "écran fissuré" }, actor);
    expect(equipment.statusPort.setStatus).toHaveBeenCalledWith(["e1"], "IN_MAINTENANCE", expect.anything());
  });

  it("double retour : ASSIGNMENT_ALREADY_RETURNED", async () => {
    const { service, repository, equipment } = setup({ assignment: assignmentRow({ status: "RETURNED" }) });
    expect(await failure(service.returnEquipment("a1", { condition: "GOOD" }, actor))).toMatchObject({ status: 409, code: "ASSIGNMENT_ALREADY_RETURNED" });
    expect(repository.createReturn).not.toHaveBeenCalled();
    expect(equipment.statusPort.setStatus).not.toHaveBeenCalled();
  });

  it("refuse le retour d'une affectation transférée", async () => {
    const { service } = setup({ assignment: assignmentRow({ status: "TRANSFERRED" }) });
    expect(await failure(service.returnEquipment("a1", { condition: "GOOD" }, actor))).toMatchObject({ code: "ASSIGNMENT_NOT_ACTIVE" });
  });

  it("course sur le retour : le second retour est refusé et ne change pas le statut", async () => {
    const { service, repository, equipment } = setup();
    repository.endActive.mockResolvedValue(0);
    expect(await failure(service.returnEquipment("a1", { condition: "GOOD" }, actor))).toMatchObject({ code: "ASSIGNMENT_ALREADY_RETURNED" });
    expect(equipment.statusPort.setStatus).not.toHaveBeenCalled();
  });

  it("consigne ASSIGNMENT_RETURNED avec la condition", async () => {
    const { service, audit } = setup();
    await service.returnEquipment("a1", { condition: "DAMAGED" }, actor);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ASSIGNMENT_RETURNED", metadata: expect.objectContaining({ condition: "DAMAGED" }) }),
    );
  });
});

describe("consultation", () => {
  it("détail inconnu : 404 ASSIGNMENT_NOT_FOUND", async () => {
    const { service } = setup({ assignment: null });
    expect(await failure(service.get(UUID))).toMatchObject({ status: 404, code: "ASSIGNMENT_NOT_FOUND" });
  });

  it("la liste est enrichie du nom de l'équipement et du bénéficiaire", async () => {
    const { service } = setup();
    const { items } = await service.list({ page: 1, limit: 20, sortBy: "assignedAt", sortOrder: "desc" });
    expect(items[0]).toMatchObject({ equipmentName: "Matériel e1", serialNumber: "SN-e1", assigneeName: "Awa Diallo" });
  });

  it("l'enrichissement se fait en lot, pas une requête par ligne", async () => {
    const { service, repository, users, equipment } = setup();
    repository.list.mockResolvedValue({ items: [assignmentRow({ id: "a1" }), assignmentRow({ id: "a2" }), assignmentRow({ id: "a3" })], total: 3 });
    await service.list({ page: 1, limit: 20, sortBy: "assignedAt", sortOrder: "desc" });
    expect(users.displayNames).toHaveBeenCalledTimes(1);
    expect(equipment.statusPort.findByIds).toHaveBeenCalledTimes(1);
  });

  it("le résumé des actives compte une entrée par équipement affecté", async () => {
    const { service, repository } = setup();
    repository.listActive.mockResolvedValue([assignmentRow({ id: "a1", equipmentId: "e1" }), assignmentRow({ id: "a2", equipmentId: "e2" })]);
    const summary = await service.activeSummary();
    expect(summary.map((s) => s.equipmentId)).toEqual(["e1", "e2"]);
    expect(summary[0]).toMatchObject({ assigneeName: "Awa Diallo", assigneeType: "USER" });
  });

  it("expose le bénéficiaire actuel de plusieurs équipements (fiche publique, export)", async () => {
    const { service } = setup();
    const map = await service.currentAssignees(["e1"]);
    expect(map.get("e1")).toEqual({ type: "USER", name: "Awa Diallo", id: "u1" });
  });
});
