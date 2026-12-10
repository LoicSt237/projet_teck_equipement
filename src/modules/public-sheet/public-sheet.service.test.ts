import { describe, expect, it, vi } from "vitest";
import type { AppError } from "../../shared/errors";
import { createPublicSheetService } from "./public-sheet.service";

const UUID = "3f2b8c1e-9d4a-4c55-8a53-2f1d6a7b9e10";

// Un équipement complet, avec TOUS les champs sensibles renseignés.
const full = {
  id: UUID,
  name: "Portable Dell",
  serialNumber: "SN-001",
  inventorySeq: 42,
  categoryId: "c1",
  supplierId: "s1",
  brand: "Dell",
  model: "Latitude",
  barcode: "BC-1",
  location: "Salle A",
  purchaseDate: new Date("2026-01-10"),
  purchasePrice: "650000",
  warrantyEndDate: new Date("2028-01-10"),
  notes: "NOTE INTERNE CONFIDENTIELLE",
  imageKey: "equipment/a.png",
  status: "ASSIGNED",
  condition: "FONCTIONNEL",
  commissionedAt: new Date("2026-02-01"),
  decommissionedAt: null,
  champAjouteDemain: "SECRET FUTUR",
  category: { id: "c1", name: "Laptop" },
  supplier: { id: "s1", name: "Fournisseur Secret SA" },
};

function setup(item: unknown = full, holder: unknown = undefined) {
  const equipment = { statusPort: { findByIds: vi.fn().mockResolvedValue(item ? [item] : []) } };
  const assignments = { currentAssignees: vi.fn().mockResolvedValue(new Map(holder ? [[UUID, holder]] : [])) };
  const storage = { save: vi.fn(), delete: vi.fn(), url: (k: string) => `http://files/${k}` };
  return { service: createPublicSheetService({ equipment: equipment as never, assignments: assignments as never, storage }), equipment };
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

describe("champs exposés", () => {
  it("expose exactement la liste prévue par la spec", async () => {
    const { service } = setup();
    const sheet = await service.get(UUID);
    expect(Object.keys(sheet).sort()).toEqual(
      [
        "name", "category", "brand", "model", "serialNumber", "inventoryNumber", "barcode", "status", "condition", "location", "imageUrl",
        "commissionedAt", "decommissionedAt", "warrantyEndDate", "assignee",
      ].sort(),
    );
    expect(sheet).toMatchObject({ name: "Portable Dell", category: "Laptop", serialNumber: "SN-001", inventoryNumber: "INV-0042", imageUrl: "http://files/equipment/a.png" });
  });

  it("n'expose ni prix, ni date d'achat, ni fournisseur, ni notes, ni identifiants, ni champ futur", async () => {
    const { service } = setup(full, { type: "USER", name: "Awa Diallo", id: "u1" });
    const text = JSON.stringify(await service.get(UUID));
    for (const secret of ["650000", "NOTE INTERNE", "Fournisseur Secret", "SECRET FUTUR", "purchase", "supplier", "notes", "assignmentId", "u1", "s1"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("équipement affecté : type et nom du bénéficiaire, sans identifiant", async () => {
    const { service } = setup(full, { type: "DEPARTMENT", name: "IT", id: "d1" });
    expect((await service.get(UUID)).assignee).toEqual({ type: "DEPARTMENT", name: "IT" });
  });

  it("équipement non affecté : bénéficiaire nul", async () => {
    const { service } = setup({ ...full, status: "AVAILABLE" });
    expect((await service.get(UUID)).assignee).toBeNull();
  });
});

describe("réponse indistincte", () => {
  it("un UUID inconnu et un identifiant mal formé donnent exactement la même réponse", async () => {
    const unknown = await failure(setup(null).service.get(UUID));
    const malformed = await failure(setup().service.get("pas-un-uuid"));
    expect(unknown).toEqual({ status: 404, code: "PUBLIC_SHEET_NOT_FOUND", message: "Fiche introuvable" });
    expect(malformed).toEqual(unknown);
  });

  it("un identifiant mal formé n'interroge même pas la base", async () => {
    const { service, equipment } = setup();
    await failure(service.get("'; DROP TABLE users;--"));
    expect(equipment.statusPort.findByIds).not.toHaveBeenCalled();
  });
});
