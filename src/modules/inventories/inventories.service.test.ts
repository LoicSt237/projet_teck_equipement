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
const item = (id: string, equipmentId: string, found = false, extra: Record<string, unknown> = {}) => ({ id, equipmentId, found, note: null, checkedAt: null, foundLocation: null, ...extra });

function setup(opts: { inventory?: Record<string, unknown> | null; items?: ReturnType<typeof item>[]; known?: string[]; existing?: string[]; closeCount?: number; expected?: string[] } = {}) {
  const tx = { tx: true };
  const db = { $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const current = opts.inventory === undefined ? inventory() : opts.inventory;
  const repository = {
    create: vi.fn().mockResolvedValue(inventory()),
    list: vi.fn().mockResolvedValue({ items: [inventory()], total: 1 }),
    findById: vi.fn().mockResolvedValue(current),
    counts: vi.fn().mockResolvedValue(new Map([["i1", { total: 4, found: 3, otherLocation: 1, explicitMissing: 0 }]])),
    createWithItems: vi.fn().mockImplementation(async (data: object, ids: string[]) => ({ ...inventory(), ...data, expected: ids.length })),
    listItems: vi.fn().mockResolvedValue(opts.items ?? []),
    findItem: vi.fn().mockImplementation(async (_i: string, itemId: string) => (opts.items ?? []).find((x) => x.id === itemId) ?? null),
    existingEquipmentIds: vi.fn().mockResolvedValue(new Set(opts.existing ?? [])),
    addItems: vi.fn().mockImplementation(async (_i: string, ids: string[]) => ids.map((e) => item(`it-${e}`, e))),
    updateItem: vi.fn().mockImplementation(async (id: string, d: object) => ({ id, ...d })),
    lockShared: vi.fn().mockResolvedValue(undefined),
    closeIfInProgress: vi.fn().mockResolvedValue(opts.closeCount ?? 1),
  };
  const known = opts.known ?? ["e1", "e2"];
  const equipment = { statusPort: { findByIds: vi.fn().mockImplementation(async (ids: string[]) => ids.filter((i) => known.includes(i)).map((id) => ({ id, name: `Matériel ${id}`, serialNumber: `SN-${id}`, inventorySeq: 42, location: "Bureau 1" }))) } };
  const users = { displayNames: vi.fn().mockResolvedValue(new Map([["aud-1", "Nina Auditeur"]])) };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const scope = {
    getDepartment: vi.fn().mockImplementation(async (id: string) => {
      if (id === "inconnu") throw Object.assign(new Error("x"), { status: 404, code: "DEPARTMENT_NOT_FOUND" });
      return { id, name: "Finance" };
    }),
    positionIdsOf: vi.fn().mockResolvedValue(["p1"]),
    userIdsOf: vi.fn().mockResolvedValue(["u1", "u2"]),
    activeEquipmentIdsOf: vi.fn().mockResolvedValue(opts.expected ?? []),
  };
  const service = createInventoriesService({ db: db as never, repository: repository as never, equipment: equipment as never, users: users as never, audit, scope });
  return { service, repository, audit, db, tx, scope };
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
    expect(repository.updateItem).toHaveBeenCalledWith("it1", { found: true, note: "RAS", checkedAt: expect.any(Date), foundLocation: null }, expect.anything());
  });

  it("garde la localisation constatée seulement si elle diffère de celle de l'équipement (casse et espaces ignorés)", async () => {
    const { service, repository } = setup({ items: [item("it1", "e1")] });
    await service.checkItem("i1", "it1", { found: true, foundLocation: "  bureau 1 " });
    expect(repository.updateItem.mock.calls[0]?.[1]).toMatchObject({ foundLocation: null });
    await service.checkItem("i1", "it1", { found: true, foundLocation: "Salle de réunion" });
    expect(repository.updateItem.mock.calls[1]?.[1]).toMatchObject({ found: true, foundLocation: "Salle de réunion" });
  });

  it("une ligne non trouvée n'enregistre jamais de localisation constatée", async () => {
    const { service, repository } = setup({ items: [item("it1", "e1")] });
    await service.checkItem("i1", "it1", { found: false, foundLocation: "Ailleurs" });
    expect(repository.updateItem.mock.calls[0]?.[1]).toMatchObject({ found: false, foundLocation: null });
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
    expect(closed.totals).toMatchObject({ total: 2, found: 1, missing: 1 });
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
    expect(detail.totals).toMatchObject({ total: 3, found: 2, missing: 1 });
    expect(detail.items[0]).toMatchObject({ equipmentName: "Matériel e1", serialNumber: "SN-e1", inventoryNumber: "INV-0042", expectedLocation: "Bureau 1", found: true });
    expect(detail.createdByName).toBe("Nina Auditeur");
  });

  it("la liste porte les totaux de chaque campagne", async () => {
    const { service } = setup();
    const { items } = await service.list({ page: 1, limit: 20, sortBy: "startedAt", sortOrder: "desc" });
    expect(items[0]?.totals).toEqual({ total: 4, found: 3, missing: 1, verified: 2, otherLocation: 1, notFound: 0, unverified: 1 });
  });
});

describe("résultat de chaque ligne et totaux détaillés", () => {
  const checked = new Date("2026-11-15T10:00:00Z");
  const items = [
    item("a", "e1", true, { checkedAt: checked }),
    item("b", "e2", true, { checkedAt: checked, foundLocation: "Salle B" }),
    item("c", "e1", false, { checkedAt: checked }),
    item("d", "e2", false),
  ];

  it("campagne en cours : vérifiée, autre localisation, introuvable (pointée) et non vérifiée", async () => {
    const { service } = setup({ items });
    const detail = await service.get("i1");
    expect(detail.items.map((i) => i.result)).toEqual(["VERIFIED", "OTHER_LOCATION", "NOT_FOUND", "UNVERIFIED"]);
    expect(detail.totals).toEqual({ total: 4, found: 2, missing: 2, verified: 1, otherLocation: 1, notFound: 1, unverified: 1 });
    expect(detail.items[1]).toMatchObject({ foundLocation: "Salle B" });
  });

  it("campagne clôturée : une ligne jamais pointée compte comme introuvable", async () => {
    const { service } = setup({ items, inventory: inventory({ status: "COMPLETED" }) });
    const detail = await service.get("i1");
    expect(detail.items.map((i) => i.result)).toEqual(["VERIFIED", "OTHER_LOCATION", "NOT_FOUND", "NOT_FOUND"]);
    expect(detail.totals).toEqual({ total: 4, found: 2, missing: 2, verified: 1, otherLocation: 1, notFound: 2, unverified: 0 });
  });

  it("exemple du service Finance : 45 lignes, 41 vérifiées, 2 ailleurs, 2 introuvables à la clôture", async () => {
    const many = [
      ...Array.from({ length: 41 }, (_, i) => item(`v${i}`, "e1", true, { checkedAt: checked })),
      ...Array.from({ length: 2 }, (_, i) => item(`o${i}`, "e1", true, { checkedAt: checked, foundLocation: "Autre" })),
      ...Array.from({ length: 2 }, (_, i) => item(`n${i}`, "e2", false)),
    ];
    const { service } = setup({ items: many, inventory: inventory({ status: "COMPLETED" }) });
    const { totals } = await service.get("i1");
    expect({ verified: totals.verified, otherLocation: totals.otherLocation, notFound: totals.notFound }).toEqual({ verified: 41, otherLocation: 2, notFound: 2 });
  });
});

describe("campagne par service", () => {
  it("ajoute les équipements détenus par le département, ses postes et ses utilisateurs, dans une transaction", async () => {
    const { service, repository, scope, db, audit } = setup({ expected: ["e1", "e2"] });
    const created = await service.create("Finance T4", actor, "dep-1");
    expect(scope.activeEquipmentIdsOf).toHaveBeenCalledWith({ userIds: ["u1", "u2"], positionIds: ["p1"], departmentIds: ["dep-1"] });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(repository.createWithItems).toHaveBeenCalledWith({ title: "Finance T4", createdById: "aud-1", departmentId: "dep-1" }, ["e1", "e2"], expect.anything());
    expect(created).toMatchObject({ departmentName: "Finance", totals: { total: 2, found: 0, missing: 2 } });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ departmentId: "dep-1", expected: 2 }) }));
  });

  it("département inconnu : 404 et aucune campagne créée", async () => {
    const { service, repository } = setup();
    expect(await failure(service.create("X", actor, "inconnu"))).toEqual({ status: 404, code: "DEPARTMENT_NOT_FOUND" });
    expect(repository.createWithItems).not.toHaveBeenCalled();
  });

  it("service sans équipement : campagne vide avec un message explicite", async () => {
    const { service } = setup({ expected: [] });
    const created = await service.create("Vide", actor, "dep-1");
    expect(created.totals.total).toBe(0);
    expect(created).toHaveProperty("message", expect.stringContaining("Aucun équipement"));
  });
});
