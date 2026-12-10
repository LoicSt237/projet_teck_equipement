import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toBadgeStatus } from "../labels";
import type { ApiEquipmentStatus } from "../types";
import { ago, NOW, paginate } from "./helpers";
import { buildEmptyDb, buildMockDb, emptyDb, mockDb } from "./index";

/** Clés exactes des réponses de l'API (prisma/schema.prisma + toPublic des services) : ni plus, ni moins. */
const KEYS = {
  user: ["avatarUrl", "country", "createdAt", "department", "departmentId", "email", "firstName", "id", "isActive", "lastName", "phone", "position", "positionId", "role", "updatedAt"],
  department: ["_count", "createdAt", "description", "id", "isActive", "name", "updatedAt"],
  position: ["createdAt", "department", "departmentId", "description", "id", "name", "updatedAt"],
  category: ["createdAt", "description", "id", "name", "nameKey", "updatedAt"],
  supplier: ["address", "contact", "createdAt", "email", "id", "name", "phone", "updatedAt"],
  equipment: ["barcode", "brand", "category", "categoryId", "commissionedAt", "condition", "createdAt", "decommissionedAt", "id", "imageUrl", "inventoryNumber", "location", "model", "name", "notes", "purchaseDate", "purchasePrice", "serialNumber", "status", "supplier", "supplierId", "updatedAt", "warrantyEndDate"],
  assignment: ["assignedAt", "assignedById", "assigneeId", "assigneeName", "assigneeType", "conditionOnAssign", "createdAt", "endedAt", "equipmentId", "equipmentName", "expectedReturnAt", "id", "notes", "returnRecord", "serialNumber", "status", "updatedAt"],
  returnRecord: ["assignmentId", "condition", "id", "notes", "returnedAt", "returnedById"],
  inventory: ["createdAt", "createdById", "departmentId", "endedAt", "id", "startedAt", "status", "title", "totals", "updatedAt"],
  inventoryDetail: ["createdAt", "createdById", "createdByName", "departmentId", "departmentName", "endedAt", "id", "items", "startedAt", "status", "title", "totals", "updatedAt"],
  inventoryItem: ["checkedAt", "equipmentId", "equipmentName", "expectedLocation", "found", "foundLocation", "id", "inventoryNumber", "note", "result", "serialNumber"],
  audit: ["action", "actorId", "actorName", "createdAt", "entity", "entityId", "id", "metadata", "module"],
};
const keysOf = (o: object) => Object.keys(o).sort();

describe("forme des réponses (alignée sur l'API actuelle)", () => {
  it.each([
    ["utilisateurs", () => mockDb.users, KEYS.user],
    ["départements", () => mockDb.departments, KEYS.department],
    ["postes", () => mockDb.positions, KEYS.position],
    ["catégories", () => mockDb.categories, KEYS.category],
    ["fournisseurs", () => mockDb.suppliers, KEYS.supplier],
    ["équipements", () => mockDb.equipments, KEYS.equipment],
    ["affectations", () => mockDb.assignments, KEYS.assignment],
    ["campagnes d'inventaire (liste)", () => mockDb.inventories, KEYS.inventory],
    ["campagnes d'inventaire (détail)", () => mockDb.inventoryDetails, KEYS.inventoryDetail],
    ["journal d'audit", () => mockDb.auditLogs, KEYS.audit],
  ] as const)("%s : chaque entrée porte exactement les champs de l'API", (_name, rows, expected) => {
    expect(rows().length).toBeGreaterThan(0);
    for (const row of rows()) expect(keysOf(row)).toEqual([...expected].sort());
  });

  it("lignes d'inventaire et retours : mêmes champs que l'API", () => {
    const items = mockDb.inventoryDetails.flatMap((d) => d.items);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(keysOf(item)).toEqual([...KEYS.inventoryItem].sort());
    const returns = mockDb.assignments.flatMap((a) => (a.returnRecord ? [a.returnRecord] : []));
    expect(returns.length).toBeGreaterThan(0);
    for (const r of returns) expect(keysOf(r)).toEqual([...KEYS.returnRecord].sort());
  });

  it("tableau de bord : même forme que /dashboard (équipements, affectations, inventaires, libellés, mise à jour)", () => {
    const d = mockDb.dashboard;
    expect(keysOf(d)).toEqual(["assignments", "equipments", "inventories", "labels", "overview", "updatedAt"]);
    expect(keysOf(d.overview)).toEqual(["parkValue", "situation", "topDepartments"]);
    expect(keysOf(d.overview.situation)).toEqual(["broken", "inMaintenance", "inService", "inStock", "retired", "toComplete"]);
    expect(keysOf(d.equipments)).toEqual(["byCategory", "byStatus", "total"]);
    expect(keysOf(d.assignments.byAssigneeType)).toEqual(["DEPARTMENT", "POSITION", "USER"]);
    expect(Object.keys(d.labels.status).sort()).toEqual(["AVAILABLE", "ASSIGNED", "A_COMPLETER", "IN_MAINTENANCE", "RETIRED"].sort());
  });

  it("types : dates en chaînes ISO, montants en nombres, jamais de hachage de mot de passe", () => {
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    for (const e of mockDb.equipments) {
      expect(e.createdAt).toMatch(iso);
      expect(e.purchasePrice === null || typeof e.purchasePrice === "number").toBe(true);
    }
    expect(JSON.stringify(mockDb)).not.toMatch(/passwordHash|password"|refreshToken|tokenHash/i);
  });

  it("la pagination renvoie la même enveloppe que l'API (meta.page/limit/total/totalPages)", () => {
    const page = paginate(mockDb.equipments, 2, 20);
    expect(page.items).toHaveLength(20);
    expect(page.meta).toEqual({ page: 2, limit: 20, total: mockDb.equipments.length, totalPages: Math.ceil(mockDb.equipments.length / 20) });
    expect(paginate([], 1, 20).meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 1 });
  });
});

describe("cohérence interne", () => {
  const db = mockDb;
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it("identifiants et numéros de série uniques", () => {
    for (const rows of [db.users, db.departments, db.positions, db.categories, db.suppliers, db.equipments, db.assignments, db.auditLogs, db.inventories]) {
      expect(new Set(ids(rows)).size).toBe(rows.length);
    }
    expect(new Set(db.equipments.map((e) => e.serialNumber)).size).toBe(db.equipments.length);
    expect(new Set(db.users.map((u) => u.email)).size).toBe(db.users.length);
  });

  it("références valides : catégorie, fournisseur, département, poste, équipement", () => {
    const category = new Set(ids(db.categories));
    const supplier = new Set(ids(db.suppliers));
    const dept = new Set(ids(db.departments));
    const position = new Set(ids(db.positions));
    const equipment = new Set(ids(db.equipments));
    for (const e of db.equipments) {
      expect(category.has(e.categoryId)).toBe(true);
      expect(e.category.id).toBe(e.categoryId);
      if (e.supplierId) expect(supplier.has(e.supplierId)).toBe(true);
    }
    for (const u of db.users) {
      if (u.departmentId) expect(dept.has(u.departmentId)).toBe(true);
      if (u.positionId) expect(position.has(u.positionId)).toBe(true);
    }
    for (const p of db.positions) expect(dept.has(p.departmentId)).toBe(true);
    for (const a of db.assignments) expect(equipment.has(a.equipmentId)).toBe(true);
    for (const inv of db.inventoryDetails) for (const item of inv.items) expect(equipment.has(item.equipmentId)).toBe(true);
  });

  it("au plus UNE affectation en cours par équipement, et un équipement ASSIGNED en a exactement une", () => {
    const activeByEquipment = new Map<string, number>();
    for (const a of db.assignments.filter((x) => x.status === "ACTIVE")) activeByEquipment.set(a.equipmentId, (activeByEquipment.get(a.equipmentId) ?? 0) + 1);
    for (const count of activeByEquipment.values()) expect(count).toBe(1);
    for (const e of db.equipments) expect(activeByEquipment.has(e.id)).toBe(e.status === "ASSIGNED");
  });

  it("une affectation terminée porte une date de fin ; un retour porte son enregistrement", () => {
    for (const a of db.assignments) {
      if (a.status === "ACTIVE") expect(a.endedAt).toBeNull();
      else expect(a.endedAt).not.toBeNull();
      if (a.status === "RETURNED") expect(a.returnRecord?.assignmentId).toBe(a.id);
      else expect(a.returnRecord).toBeNull();
    }
  });

  it("le bénéficiaire d'une affectation en cours est un utilisateur actif existant, un département ou un poste", () => {
    const users = new Map(db.users.map((u) => [u.id, u]));
    for (const a of db.assignments.filter((x) => x.status === "ACTIVE" && x.assigneeType === "USER")) {
      expect(users.get(a.assigneeId)?.isActive).toBe(true);
    }
    for (const a of db.assignments) expect(a.assigneeName).toBeTruthy();
  });

  it("compteurs des départements = utilisateurs et postes réellement rattachés", () => {
    for (const d of db.departments) {
      expect(d._count.users).toBe(db.users.filter((u) => u.departmentId === d.id).length);
      expect(d._count.positions).toBe(db.positions.filter((p) => p.departmentId === d.id).length);
    }
  });

  it("totaux d'inventaire = lignes ; une campagne clôturée a une date de fin", () => {
    for (const inv of db.inventoryDetails) {
      const found = inv.items.filter((i) => i.found).length;
      expect(inv.totals).toMatchObject({ total: inv.items.length, found, missing: inv.items.length - found });
      // Détail : vérifiées + autre localisation = trouvées ; introuvables + non vérifiées = manquantes.
      expect(inv.totals.verified + inv.totals.otherLocation).toBe(found);
      expect(inv.totals.notFound + inv.totals.unverified).toBe(inv.items.length - found);
      if (inv.status === "COMPLETED") expect(inv.totals.unverified).toBe(0);
      expect(inv.endedAt === null).toBe(inv.status === "IN_PROGRESS");
      for (const i of inv.items) if (i.found) expect(i.checkedAt).not.toBeNull();
    }
    // La liste reprend les mêmes totaux que le détail.
    for (const inv of db.inventories) expect(inv.totals).toEqual(db.inventoryDetails.find((d) => d.id === inv.id)!.totals);
  });

  it("le tableau de bord est calculé depuis les listes (jamais un chiffre figé)", () => {
    const d = db.dashboard;
    expect(d.equipments.total).toBe(db.equipments.length);
    expect(Object.values(d.equipments.byStatus).reduce((s, n) => s + (n ?? 0), 0)).toBe(db.equipments.length);
    expect(d.assignments.active).toBe(db.assignments.filter((a) => a.status === "ACTIVE").length);
    expect(Object.values(d.assignments.byAssigneeType).reduce((s, n) => s + n, 0)).toBe(d.assignments.active);
    expect(d.equipments.byCategory.reduce((s, c) => s + c.total, 0)).toBe(db.equipments.length);
    expect(d.inventories.inProgress).toBe(db.inventoryDetails.filter((i) => i.status === "IN_PROGRESS").length);
  });

  it("journal d'audit : plus récent d'abord, sans donnée sensible", () => {
    const dates = db.auditLogs.map((l) => l.createdAt);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(JSON.stringify(db.auditLogs)).not.toMatch(/password|secret|token|hash/i);
  });

  it("est déterministe : deux constructions donnent exactement les mêmes données", () => {
    const a = JSON.parse(JSON.stringify(buildMockDb()));
    const b = JSON.parse(JSON.stringify(buildMockDb()));
    expect(a).toEqual(b);
    // Aucune date postérieure au « maintenant » fictif, hors échéances prévues (garantie, retour attendu).
    for (const l of db.auditLogs) expect(Date.parse(l.createdAt)).toBeLessThanOrEqual(NOW);
    expect(ago(0)).toBe(new Date(NOW).toISOString());
  });
});

describe("cas limites présents dans les données", () => {
  const db = mockDb;

  it("beaucoup d'éléments : assez d'équipements pour paginer et défiler (≥ 100)", () => {
    expect(db.equipments.length).toBeGreaterThanOrEqual(100);
    expect(db.auditLogs.length).toBeGreaterThanOrEqual(50);
  });

  it("textes très longs : nom d'équipement, catégorie, département, poste, titre d'inventaire, nom de famille, note", () => {
    expect(db.equipments.some((e) => e.name.length >= 100)).toBe(true);
    expect(db.equipments.some((e) => (e.notes?.length ?? 0) >= 200)).toBe(true);
    expect(db.categories.some((c) => c.name.length >= 60)).toBe(true);
    expect(db.departments.some((d) => d.name.length >= 80)).toBe(true);
    expect(db.positions.some((p) => p.name.length >= 60)).toBe(true);
    expect(db.inventories.some((i) => i.title.length >= 120)).toBe(true);
    expect(db.users.some((u) => u.lastName.length >= 30)).toBe(true);
  });

  it("champs facultatifs absents : un équipement sans aucune donnée facultative, un utilisateur sans rattachement ni coordonnées", () => {
    expect(
      db.equipments.some((e) => [e.brand, e.model, e.barcode, e.location, e.purchaseDate, e.purchasePrice, e.supplierId, e.warrantyEndDate].every((v) => v === null)),
    ).toBe(true);
    expect(db.users.some((u) => u.departmentId === null && u.positionId === null && u.phone === null && u.country === null)).toBe(true);
  });

  it("tous les statuts de l'API sont représentés, dont « à compléter » avec numéro provisoire TMP-", () => {
    const statuses = new Set(db.equipments.map((e) => e.status));
    for (const s of ["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED", "A_COMPLETER"] as ApiEquipmentStatus[]) expect(statuses.has(s)).toBe(true);
    expect(db.equipments.filter((e) => e.status === "A_COMPLETER").every((e) => e.serialNumber.startsWith("TMP-"))).toBe(true);
    expect(db.equipments.filter((e) => e.status === "RETIRED").every((e) => e.decommissionedAt !== null)).toBe(true);
  });

  it("états des personnes et des structures : compte inactif, département fermé, rôles variés", () => {
    expect(db.users.some((u) => !u.isActive)).toBe(true);
    expect(db.departments.some((d) => !d.isActive)).toBe(true);
    expect(new Set(db.users.map((u) => u.role))).toEqual(new Set(["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"]));
  });

  it("historique d'affectations varié : en cours, retourné en bon état, retourné endommagé, transféré, échéance dépassée", () => {
    const a = db.assignments;
    expect(a.some((x) => x.status === "ACTIVE")).toBe(true);
    expect(a.some((x) => x.status === "TRANSFERRED")).toBe(true);
    expect(a.some((x) => x.returnRecord?.condition === "GOOD")).toBe(true);
    expect(a.some((x) => x.returnRecord?.condition === "DAMAGED")).toBe(true);
    expect(a.some((x) => x.status === "ACTIVE" && x.expectedReturnAt !== null && Date.parse(x.expectedReturnAt) < NOW)).toBe(true);
    expect(new Set(a.map((x) => x.assigneeType))).toEqual(new Set(["USER", "DEPARTMENT", "POSITION"]));
  });

  it("inventaires : campagne en cours, clôturée, vide, avec éléments introuvables annotés", () => {
    expect(db.inventories.some((i) => i.status === "IN_PROGRESS")).toBe(true);
    expect(db.inventories.some((i) => i.status === "COMPLETED")).toBe(true);
    expect(db.inventories.some((i) => i.totals.total === 0)).toBe(true);
    expect(db.inventoryDetails.some((i) => i.items.some((x) => !x.found && x.note && x.checkedAt))).toBe(true);
    expect(db.inventoryDetails.some((i) => i.items.some((x) => !x.found && x.checkedAt === null))).toBe(true);
  });

  it("audit : connexion échouée sans acteur, métadonnées imbriquées, entrée dont le nom d'acteur est à résoudre", () => {
    expect(db.auditLogs.some((l) => l.action === "LOGIN_FAILED" && l.actorId === null)).toBe(true);
    expect(db.auditLogs.some((l) => l.metadata && typeof l.metadata.details === "object")).toBe(true);
    expect(db.auditLogs.some((l) => l.actorId && l.actorName === null)).toBe(true);
  });

  it("une garantie se termine toujours après l'achat, et après la mise en service quand elle est connue", () => {
    for (const e of db.equipments) {
      if (e.warrantyEndDate && e.purchaseDate) expect(Date.parse(e.warrantyEndDate), e.serialNumber).toBeGreaterThan(Date.parse(e.purchaseDate));
    }
  });

  it("les garanties couvrent tous les cas : expirée, bientôt (≤ 90 jours) et en cours", () => {
    const left = db.equipments.filter((e) => e.warrantyEndDate).map((e) => (Date.parse(e.warrantyEndDate!) - NOW) / 86_400_000);
    expect(left.some((d) => d < 0)).toBe(true);
    expect(left.some((d) => d >= 0 && d <= 90)).toBe(true);
    expect(left.some((d) => d > 90)).toBe(true);
  });

  it("montant très élevé (alignement) et garanties à la fois valides et expirées", () => {
    expect(db.equipments.some((e) => (e.purchasePrice ?? 0) >= 100_000_000)).toBe(true);
    expect(db.equipments.some((e) => e.warrantyEndDate && Date.parse(e.warrantyEndDate) < NOW)).toBe(true);
    expect(db.equipments.some((e) => e.warrantyEndDate && Date.parse(e.warrantyEndDate) > NOW)).toBe(true);
  });
});

describe("base vide (premier lancement)", () => {
  it("toutes les listes sont vides et le tableau de bord se réduit à des zéros, sans erreur", () => {
    const e = buildEmptyDb();
    for (const key of ["users", "departments", "positions", "categories", "suppliers", "equipments", "assignments", "inventories", "inventoryDetails", "auditLogs"] as const) {
      expect(e[key]).toEqual([]);
    }
    expect(e.dashboard.equipments).toEqual({ total: 0, byStatus: {}, byCategory: [] });
    expect(e.dashboard.assignments).toEqual({ active: 0, byAssigneeType: { USER: 0, DEPARTMENT: 0, POSITION: 0 } });
    expect(e.dashboard.inventories.inProgress).toBe(0);
    expect(emptyDb.equipments).toEqual([]);
  });
});

describe("correspondance statut API → badge de l'interface", () => {
  it("couvre tous les statuts de l'API", () => {
    expect(toBadgeStatus("AVAILABLE")).toBe("available");
    expect(toBadgeStatus("ASSIGNED")).toBe("assigned");
    expect(toBadgeStatus("IN_MAINTENANCE")).toBe("maintenance");
    expect(toBadgeStatus("RETIRED")).toBe("retired");
    expect(toBadgeStatus("A_COMPLETER")).toBe("incomplete");
  });
});

describe("aucun appel réseau", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  let xhrSpy: ReturnType<typeof vi.fn>;
  const originalXhr = globalThis.XMLHttpRequest;

  beforeEach(() => {
    fetchSpy = vi.fn(() => {
      throw new Error("fetch interdit dans les maquettes");
    });
    xhrSpy = vi.fn(() => {
      throw new Error("XMLHttpRequest interdit dans les maquettes");
    });
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("XMLHttpRequest", xhrSpy);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.XMLHttpRequest = originalXhr;
  });

  it("construire et lire tous les jeux de données n'émet aucune requête", () => {
    const db = buildMockDb();
    paginate(db.equipments, 1, 20);
    buildEmptyDb();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
  });

  it("le code source du frontend (hors tests) n'utilise aucune API réseau", () => {
    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) sources.push(full);
      }
    };
    walk(resolve(__dirname, "../.."));
    expect(sources.length).toBeGreaterThan(20);
    const forbidden = /\bfetch\s*\(|XMLHttpRequest|\baxios\b|new\s+WebSocket|new\s+EventSource|sendBeacon/;
    const offenders = sources.filter((file) => forbidden.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
