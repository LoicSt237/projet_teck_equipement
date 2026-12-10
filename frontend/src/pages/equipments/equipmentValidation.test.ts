import { describe, expect, it } from "vitest";
import { EMPTY_EQUIPMENT, EQUIPMENT_FIELDS, parsePrice, SELECTABLE_STATUSES, toApiPayload, validateEquipment, type EquipmentValues } from "./equipmentValidation";

const valid: EquipmentValues = { ...EMPTY_EQUIPMENT, name: "Portable Dell", serialNumber: "SN-2026-00999", categoryId: "c1" };
const errorsOf = (patch: Partial<EquipmentValues>) => validateEquipment({ ...valid, ...patch });
const NBSP = String.fromCharCode(0x00a0);

describe("champs obligatoires", () => {
  it("un formulaire vide signale exactement nom, numéro de série et catégorie, avec un message qui dit quoi faire", () => {
    const e = validateEquipment(EMPTY_EQUIPMENT);
    expect(Object.keys(e).sort()).toEqual(["categoryId", "name", "serialNumber"]);
    expect(e.name).toBe("Saisissez le nom de l'équipement.");
    expect(e.serialNumber).toBe("Saisissez le numéro de série inscrit sur l'équipement.");
    expect(e.categoryId).toBe("Choisissez une catégorie.");
  });

  it("un formulaire minimal valide ne produit aucune erreur", () => {
    expect(validateEquipment(valid)).toEqual({});
  });

  it("des espaces seuls ne comptent pas comme une saisie", () => {
    expect(errorsOf({ name: "    ", serialNumber: "   " })).toMatchObject({ name: expect.any(String), serialNumber: expect.any(String) });
  });
});

describe("longueurs, comme l'API", () => {
  it("nom : 2 à 200 caractères", () => {
    expect(errorsOf({ name: "A" }).name).toBe("Le nom doit contenir au moins 2 caractères.");
    expect(errorsOf({ name: "AB" }).name).toBeUndefined();
    expect(errorsOf({ name: "x".repeat(200) }).name).toBeUndefined();
    expect(errorsOf({ name: "x".repeat(201) }).name).toBe("Le nom ne doit pas dépasser 200 caractères.");
  });

  it("numéro de série : 3 à 100 caractères", () => {
    expect(errorsOf({ serialNumber: "ab" }).serialNumber).toMatch(/au moins 3/);
    expect(errorsOf({ serialNumber: "x".repeat(100) }).serialNumber).toBeUndefined();
    expect(errorsOf({ serialNumber: "x".repeat(101) }).serialNumber).toMatch(/100 caractères/);
  });

  it("marque, modèle, code-barres : 100 ; emplacement : 200 ; notes : 2 000 avec le nombre de caractères en trop", () => {
    expect(errorsOf({ brand: "x".repeat(101) }).brand).toBe("La marque ne doit pas dépasser 100 caractères.");
    expect(errorsOf({ model: "x".repeat(101) }).model).toBeDefined();
    expect(errorsOf({ barcode: "x".repeat(101) }).barcode).toBeDefined();
    expect(errorsOf({ location: "x".repeat(201) }).location).toBe("L'emplacement ne doit pas dépasser 200 caractères.");
    expect(errorsOf({ notes: "x".repeat(2000) }).notes).toBeUndefined();
    expect(errorsOf({ notes: "x".repeat(2013) }).notes).toMatch(/13 en trop/);
  });
});

describe("prix", () => {
  it.each([
    ["850000", 850000],
    ["850 000", 850000],
    [`850${NBSP}000`, 850000],
    ["850000,50", 850000.5],
    ["850000.5", 850000.5],
    ["0", 0],
    ["", null],
    ["   ", null],
  ])("« %s » est lu comme %s", (raw, expected) => {
    expect(parsePrice(raw)).toBe(expected);
  });

  it("refuse le texte, les décimales excessives et les négatifs, avec le bon message", () => {
    expect(errorsOf({ purchasePrice: "beaucoup" }).purchasePrice).toBe("Saisissez un montant en FCFA, par exemple 850 000.");
    expect(errorsOf({ purchasePrice: "12,345" }).purchasePrice).toMatch(/montant en FCFA/);
    expect(errorsOf({ purchasePrice: "-10" }).purchasePrice).toBe("Le prix ne peut pas être négatif.");
  });

  it("accepte un prix très élevé et refuse ce qui dépasse la capacité de la base", () => {
    expect(errorsOf({ purchasePrice: "124 500 000" }).purchasePrice).toBeUndefined();
    expect(errorsOf({ purchasePrice: "1 000 000 000 000" }).purchasePrice).toBe("Ce montant est trop élevé.");
  });
});

describe("dates", () => {
  it("refuse une date illisible ou inexistante", () => {
    expect(errorsOf({ purchaseDate: "demain" }).purchaseDate).toBe("Saisissez une date valide.");
    expect(errorsOf({ purchaseDate: "2026-02-30" }).purchaseDate).toBe("Saisissez une date valide.");
    expect(errorsOf({ purchaseDate: "2026-02-28" }).purchaseDate).toBeUndefined();
  });

  it("la garantie ne se termine pas avant l'achat", () => {
    expect(errorsOf({ purchaseDate: "2026-05-01", warrantyEndDate: "2026-04-30" }).warrantyEndDate).toBe("La garantie ne peut pas se terminer avant la date d'achat.");
    expect(errorsOf({ purchaseDate: "2026-05-01", warrantyEndDate: "2026-05-01" }).warrantyEndDate).toBeUndefined();
    expect(errorsOf({ warrantyEndDate: "2020-01-01" }).warrantyEndDate).toBeUndefined(); // sans date d'achat, rien à comparer
  });

  it("la mise hors service ne précède pas la mise en service (règle de l'API)", () => {
    expect(errorsOf({ commissionedAt: "2026-06-01", decommissionedAt: "2026-05-31" }).decommissionedAt).toBe("La mise hors service ne peut pas précéder la mise en service.");
    expect(errorsOf({ commissionedAt: "2026-06-01", decommissionedAt: "2026-06-01" }).decommissionedAt).toBeUndefined();
  });

  it("une date invalide n'ajoute pas un second message d'incohérence", () => {
    const e = errorsOf({ purchaseDate: "n'importe quoi", warrantyEndDate: "2020-01-01" });
    expect(e.purchaseDate).toBeDefined();
    expect(e.warrantyEndDate).toBeUndefined();
  });
});

describe("statut", () => {
  it("« Affecté » est réservé au module d'affectation : jamais proposé ni accepté", () => {
    expect(SELECTABLE_STATUSES).not.toContain("ASSIGNED");
    expect(errorsOf({ status: "ASSIGNED" }).status).toBe("Choisissez un statut dans la liste.");
    for (const s of SELECTABLE_STATUSES) expect(errorsOf({ status: s }).status).toBeUndefined();
  });

  it("un équipement DÉJÀ affecté peut être enregistré : son statut verrouillé « Affecté » est accepté, et seulement dans ce cas", () => {
    const values = { ...EMPTY_EQUIPMENT, name: "Portable", serialNumber: "SN-1234", categoryId: "c1", status: "ASSIGNED" };
    expect(validateEquipment(values, { currentStatus: "ASSIGNED" }).status).toBeUndefined();
    expect(validateEquipment(values, { currentStatus: "AVAILABLE" }).status).toBe("Choisissez un statut dans la liste.");
    expect(validateEquipment(values).status).toBe("Choisissez un statut dans la liste.");
  });
});

describe("toApiPayload", () => {
  it("nettoie les textes, remplace les champs vides par null et lit le prix comme un nombre", () => {
    const payload = toApiPayload({ ...valid, name: "  Portable Dell  ", brand: " Dell ", model: "", purchasePrice: "850 000", purchaseDate: "2026-03-01", supplierId: "" });
    expect(payload).toMatchObject({
      name: "Portable Dell",
      brand: "Dell",
      model: null,
      barcode: null,
      supplierId: null,
      purchasePrice: 850000,
      purchaseDate: "2026-03-01",
      status: "AVAILABLE",
      condition: "FONCTIONNEL",
    });
  });

  it("un prix vide donne null, jamais 0 ni NaN", () => {
    expect(toApiPayload(valid).purchasePrice).toBeNull();
    expect(toApiPayload({ ...valid, purchasePrice: "0" }).purchasePrice).toBe(0);
  });
});

describe("ordre des champs", () => {
  it("couvre tous les champs une seule fois, nom en premier (le focus va au premier champ invalide)", () => {
    expect(new Set(EQUIPMENT_FIELDS).size).toBe(EQUIPMENT_FIELDS.length);
    expect(EQUIPMENT_FIELDS[0]).toBe("name");
    expect([...EQUIPMENT_FIELDS].sort()).toEqual(Object.keys(EMPTY_EQUIPMENT).sort());
  });
});
