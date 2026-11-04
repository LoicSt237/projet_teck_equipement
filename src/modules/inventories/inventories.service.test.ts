import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../shared/auth/middleware";
import type { AppError } from "../../shared/errors";
import { createInventoriesService } from "./inventories.service";

const actor: AuthUser = { id: "aud-1", role: "AUDITEUR" };
const inventory = (extra: Record<string, unknown> = {}) => ({
  id: "i1",
  title: "Inventaire T4",
  status: "IN_PROGRESS",
  startedAt: new Date(),
  endedAt: null,
  createdById: "aud-1",
  ...extra,
});
const item = (id: string, equipmentId: string, found = false) => ({ id, equipmentId, found, note: null, checkedAt: null });

function setup(opts: { inventory?: Record<string, unknown> | null; items?: ReturnType<typeof item>[]; known?: string[]; existing?: string[]; closeCount?: number } = {}) {
  const tx = { tx: true };
  const db = { $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const current = opts.inventory === undefined ? inventory() : opts.inventory;
  const repository = {
    create: vi.fn().mockResolvedValue(inventory()),
    list: vi.fn().mockResolvedValue({ items: [inventory()], total: 1 }),
    findById: vi.fn().mockResolvedValue(current),
    counts: vi.fn().mockResolvedValue(new Map([["i1", { total: 4, found: 3 }]])),
    listItems: vi.fn().mockResolvedValue(opts.items ?? []),
    findItem: vi.fn().mockImplementation(async (_i: string, itemId: string) => (opts.items ?? []).find((x) => x.id === itemId) ?? null),
    existingEquipmentIds: vi.fn().mockResolvedValue(new Set(opts.existing ?? [])),
    addItems: vi.fn().mockImplementation(async (_i: string, ids: string[]) => ids.map((e) => item(`it-${e}`, e))),
    updateItem: vi.fn().mockImplementation(async (id: string, d: object) => ({ id, ...d })),
    lockShared: vi.fn().mockResolvedValue(undefined),
    closeIfInProgress: vi.fn().mockResolvedValue(opts.closeCount ?? 1),
  };
  const known = opts.known ?? ["e1", "e2"];
  const equipment = { statusPort: { findByIds: vi.fn().mockImplementation(async (ids: string[]) => ids.filter((i) => known.includes(i)).map((id) => ({ id, name: `Matériel ${id}`, serialNumber: `SN-${id}` }))) } };
  const users = { displayNames: vi.fn().mockResolvedValue(new Map([["aud-1", "Nina Auditeur"]])) };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const service = createInventoriesService({ db: db as never, repository: repository as never, equipment: equipment as never, users: users as never, audit });
  return { service, repository, audit, db, tx };
}

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const err = e as AppError;
    return { status: err.status, code: err.code };
  }
  return null;
};

describe("création", () => {
  it("crée une campagne IN_PROGRESS avec son créateur et l'audit", async () => {
    const { service, repository, audit } = setup();
    const created = await service.create("Inventaire T4", actor);
    expect(repository.create).toHaveBeenCalledWith({ title: "Inventaire T4", createdById: "aud-1" });
    expect(created).toMatchObject({ status: "IN_PROGRESS", totals: { total: 0, found: 0, missing: 0 } });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "INVENTORY_CREATED", actorId: "aud-1" }));
  });
});

describe("ajout d'équipements", () => {
  it("ajoute les équipements avec l'état initial « non trouvé », sous verrou, dans une transaction", async () => {
    const { service, repository, db, tx } = setup();
    expect(await service.addItems("i1", ["e1", "e2"], actor)).toEqual({ added: 2 });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(repository.lockShared).toHaveBeenCalledWith("i1", tx);
    expect(repository.addItems).toHaveBeenCalledWith("i1", ["e1", "e2"], tx);
  });

  it("refuse un équipement déjà présent (409) et n'en ajoute aucun", async () => {
    const { service, repository } = setup({ existing: ["e2"] });
    expect(await failure(service.addItems("i1", ["e1", "e2"], actor))).toEqual({ status: 409, code: "INVENTORY_ITEM_ALREADY_EXISTS" });
    expect(repository.addItems).not.toHaveBeenCalled();
  });

  it("le même équipement ajouté deux fois : la seconde tentative est refusée (violation d'unicité concurrente)", async () => {
    const { service, repository } = setup();
    repository.addItems.mockRejectedValue({ code: "P2002" });
    expect(await failure(service.addItems("i1", ["e1"], actor))).toEqual({ status: 409, code: "INVENTORY_ITEM_ALREADY_EXISTS" });
  });

  it("refuse un équipement inexistant (404)", async () => {
    const { service, repository, db } = setup();
    expect(await failure(service.addItems("i1", ["e1", "inconnu"], actor))).toEqual({ status: 404, code: "EQUIPMENT_NOT_FOUND" });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(repository.addItems).not.toHaveBeenCalled();
  });

  it("refuse l'ajout à une campagne clôturée", async () => {
    const { service, repository } = setup({ inventory: inventory({ status: "COMPLETED" }) });
    expect(await failure(service.addItems("i1", ["e1"], actor))).toEqual({ status: 409, code: "INVENTORY_CLOSED" });
    expect(repository.addItems).not.toHaveBeenCalled();
  });

  it("404 sur une campagne inconnue", async () => {
    const { service } = setup({ inventory: null });
    expect(await failure(service.addItems("x", ["e1"], actor))).toEqual({ status: 404, code: "INVENTORY_NOT_FOUND" });
  });

  it("dédoublonne les identifiants du lot", async () => {
    const { service, repository } = setup();
    await service.addItems("i1", ["e1", "e1"], actor);
    expect(repository.addItems.mock.calls[0]?.[1]).toEqual(["e1"]);
  });
});

describe("pointage", () => {
  it("marque un équipement trouvé avec une date de vérification", async () => {
    const { service, repository } = setup({ items: [item("it1", "e1")] });
    await service.checkItem("i1", "it1", { found: true, note: "RAS" });
    expect(repository.updateItem).toHaveBeenCalledWith("it1", { found: true, note: "RAS", checkedAt: expect.any(Date) }, expect.anything());
  });

  it("peut aussi marquer non trouvé (et date quand même la vérification)", async () => {
    const { service, repository } = setup({ items: [item("it1", "e1", true)] });
    await service.checkItem("i1", "it1", { found: false });
    expect(repository.updateItem.mock.calls[0]?.[1]).toMatchObject({ found: false, checkedAt: expect.any(Date) });
  });

  it("refuse le pointage d'une campagne clôturée avec INVENTORY_CLOSED", async () => {
    const { service, repository } = setup({ inventory: inventory({ status: "COMPLETED" }), items: [item("it1", "e1")] });
    expect(await failure(service.checkItem("i1", "it1", { found: true }))).toEqual({ status: 409, code: "INVENTORY_CLOSED" });
    expect(repository.updateItem).not.toHaveBeenCalled();
  });

  it("404 sur une ligne inconnue", async () => {
    const { service } = setup({ items: [] });
    expect(await failure(service.checkItem("i1", "inconnue", { found: true }))).toEqual({ status: 404, code: "INVENTORY_ITEM_NOT_FOUND" });
  });
});

describe("clôture", () => {
  it("passe la campagne à COMPLETED et consigne l'audit", async () => {
    const { service, audit } = setup({ items: [item("it1", "e1", true), item("it2", "e2")] });
    const closed = await service.close("i1", actor);
    expect(closed.totals).toEqual({ total: 2, found: 1, missing: 1 });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "INVENTORY_CLOSED" }));
  });

  it("refuse de clôturer deux fois (la clôture conditionnelle ne modifie aucune ligne)", async () => {
    const { service } = setup({ closeCount: 0 });
    expect(await failure(service.close("i1", actor))).toEqual({ status: 409, code: "INVENTORY_CLOSED" });
  });
});

describe("consultation", () => {
  it("le détail contient les lignes enrichies et les totaux trouvés / manquants", async () => {
    const { service } = setup({ items: [item("it1", "e1", true), item("it2", "e2", false), item("it3", "e1", true)] });
    const detail = await service.get("i1");
    expect(detail.totals).toEqual({ total: 3, found: 2, missing: 1 });
    expect(detail.items[0]).toMatchObject({ equipmentName: "Matériel e1", serialNumber: "SN-e1", found: true });
    expect(detail.createdByName).toBe("Nina Auditeur");
  });

  it("la liste porte les totaux de chaque campagne", async () => {
    const { service } = setup();
    const { items } = await service.list({ page: 1, limit: 20, sortBy: "startedAt", sortOrder: "desc" });
    expect(items[0]?.totals).toEqual({ total: 4, found: 3, missing: 1 });
  });
});
