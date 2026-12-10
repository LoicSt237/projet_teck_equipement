import type { ApiEquipmentStatus, Category, Equipment, Supplier } from "../types";
import { formatInventoryNumber } from "../../lib/inventoryNumber";
import { ago, NOW, uid } from "./helpers";

// ------------------------------------------------------------------------------------------------ Catégories, fournisseurs

const CATEGORY_SEEDS = [
  { n: 1, name: "Informatique", description: "Ordinateurs, écrans, imprimantes et périphériques." },
  { n: 2, name: "Mobilier", description: "Bureaux, sièges et rangements." },
  { n: 3, name: "Réseau", description: null },
  { n: 4, name: "Téléphonie", description: "Postes fixes et accessoires." },
  { n: 5, name: "Audiovisuel", description: null },
  // Cas limite : nom de catégorie très long.
  { n: 6, name: "Matériel de laboratoire, d'instrumentation de mesure et d'étalonnage des équipements", description: null },
];

export const buildCategories = (): Category[] =>
  CATEGORY_SEEDS.map((c) => ({
    id: uid("category", c.n),
    name: c.name,
    nameKey: c.name.trim().toLowerCase(),
    description: c.description,
    createdAt: ago(420 - c.n * 7),
    updatedAt: ago(60 + c.n),
  }));

const SUPPLIER_SEEDS = [
  { n: 1, name: "Cameroun Informatique SARL", contact: "Service commercial", email: "ventes@cam-info.example", phone: "+237 233 42 18 90", address: "Rue de la Joie, Akwa, Douala" },
  { n: 2, name: "MobiPro Équipements", contact: null, email: "contact@mobipro.example", phone: null, address: null },
  { n: 3, name: "Réseaux & Télécoms d'Afrique centrale", contact: "M. Essomba", email: null, phone: "+237 222 31 55 02", address: "Avenue Kennedy, Yaoundé" },
  { n: 4, name: "Bureau Plus", contact: null, email: null, phone: null, address: null },
];

export const buildSuppliers = (): Supplier[] =>
  SUPPLIER_SEEDS.map((s) => ({
    id: uid("supplier", s.n),
    name: s.name,
    contact: s.contact,
    email: s.email,
    phone: s.phone,
    address: s.address,
    createdAt: ago(380 - s.n * 9),
    updatedAt: ago(40 + s.n),
  }));

// ------------------------------------------------------------------------------------------------ Équipements

interface Template {
  name: string;
  categoryN: number;
  brand: string | null;
  model: string | null;
  price: number;
  supplierN: number | null;
}

const TEMPLATES: Template[] = [
  { name: "Portable Dell Latitude 5440", categoryN: 1, brand: "Dell", model: "Latitude 5440", price: 850_000, supplierN: 1 },
  { name: "Écran HP 27 pouces", categoryN: 1, brand: "HP", model: "E27 G5", price: 210_000, supplierN: 1 },
  { name: "Imprimante laser Brother", categoryN: 1, brand: "Brother", model: "HL-L2350DW", price: 145_000, supplierN: 1 },
  { name: "Poste de travail Lenovo ThinkCentre", categoryN: 1, brand: "Lenovo", model: "M70q", price: 620_000, supplierN: 1 },
  { name: "Routeur Cisco ISR", categoryN: 3, brand: "Cisco", model: "ISR 1100", price: 1_250_000, supplierN: 3 },
  { name: "Commutateur 24 ports", categoryN: 3, brand: "TP-Link", model: "TL-SG1024", price: 98_000, supplierN: 3 },
  { name: "Bureau réglable en hauteur", categoryN: 2, brand: "Bureau Plus", model: "Ergo 160", price: 260_000, supplierN: 4 },
  { name: "Fauteuil ergonomique", categoryN: 2, brand: "Bureau Plus", model: "Confort Pro", price: 135_000, supplierN: 4 },
  { name: "Téléphone IP", categoryN: 4, brand: "Yealink", model: "T54W", price: 110_000, supplierN: 2 },
  { name: "Vidéoprojecteur Epson", categoryN: 5, brand: "Epson", model: "EB-X49", price: 480_000, supplierN: 2 },
  { name: "Onduleur APC 1500 VA", categoryN: 1, brand: "APC", model: "Back-UPS Pro", price: 190_000, supplierN: 1 },
  { name: "Caméra de visioconférence", categoryN: 5, brand: "Logitech", model: "Rally Bar", price: 1_350_000, supplierN: 2 },
];

const LOCATIONS = ["Siège – Bureau 12", "Entrepôt central", "Agence de Douala", "Salle serveur", "Agence de Yaoundé"];

/** Nombre total d'équipements fictifs : assez pour tester la pagination et les longues listes. */
export const EQUIPMENT_COUNT = 128;

function statusFor(n: number): ApiEquipmentStatus {
  const r = n % 10;
  if (r <= 4) return "ASSIGNED";
  if (r <= 7) return "AVAILABLE";
  if (r === 8) return "IN_MAINTENANCE";
  return n % 20 === 9 ? "RETIRED" : "A_COMPLETER";
}

const refOf = (categoryN: number) => ({ id: uid("category", categoryN), name: CATEGORY_SEEDS.find((c) => c.n === categoryN)!.name });
const supplierRef = (n: number | null) => (n === null ? null : { id: uid("supplier", n), name: SUPPLIER_SEEDS.find((s) => s.n === n)!.name });

function build(n: number): Equipment {
  const t = TEMPLATES[(n * 7) % TEMPLATES.length];
  const status = statusFor(n);
  const incomplete = status === "A_COMPLETER";
  const purchaseAgeDays = 120 + ((n * 13) % 900);
  const purchased = ago(purchaseAgeDays);
  // Garantie de 12, 24 ou 36 mois à compter de l'achat : certaines sont expirées, d'autres en cours ou proches de l'échéance.
  const warrantyEnd = new Date(NOW - purchaseAgeDays * 86_400_000 + 365 * (1 + (n % 3)) * 86_400_000).toISOString();
  const base: Equipment = {
    id: uid("equipment", n),
    name: t.name,
    // Numéro provisoire pour les équipements à compléter (import sans numéro de série), sinon numéro réel.
    serialNumber: incomplete ? `TMP-20260901-${String(n).padStart(4, "0")}` : `SN-2026-${String(n).padStart(5, "0")}`,
    inventoryNumber: formatInventoryNumber(n),
    categoryId: uid("category", t.categoryN),
    supplierId: t.supplierN ? uid("supplier", t.supplierN) : null,
    brand: t.brand,
    model: t.model,
    barcode: incomplete ? null : `61${String(n).padStart(11, "0")}`,
    location: LOCATIONS[n % LOCATIONS.length],
    purchaseDate: purchased,
    purchasePrice: incomplete ? null : t.price,
    warrantyEndDate: warrantyEnd,
    notes: null,
    status,
    condition: status === "IN_MAINTENANCE" || status === "RETIRED" ? "NON_FONCTIONNEL" : "FONCTIONNEL",
    commissionedAt: incomplete ? null : ago(100 + ((n * 13) % 900)),
    decommissionedAt: status === "RETIRED" ? ago(15 + (n % 40)) : null,
    createdAt: ago(110 + ((n * 11) % 800)),
    updatedAt: ago(n % 30),
    category: refOf(t.categoryN),
    supplier: supplierRef(t.supplierN),
    imageUrl: null,
  };
  return base;
}

/** Cas limites posés à la main par-dessus la génération, pour exercer les écrans. */
const OVERRIDES: Record<number, Partial<Equipment>> = {
  // Nom et notes très longs, catégorie au nom très long.
  3: {
    name: "Serveur de stockage réseau en rack 19 pouces avec double alimentation redondante, salle technique du deuxième étage, bâtiment annexe",
    serialNumber: "SN-2026-00003-LONGUE-REFERENCE-INTERNE-DU-CONSTRUCTEUR-0042",
    notes:
      "Remplacement du ventilateur n° 2 prévu après réception de la pièce commandée auprès du constructeur. En attendant, l'équipement fonctionne en mode dégradé : ne pas l'utiliser pour les sauvegardes de fin de mois. Voir le ticket de maintenance et le contrat de support associé (contrat n° 2025-RT-118).",
    categoryId: uid("category", 6),
    category: refOf(6),
    status: "IN_MAINTENANCE",
    condition: "NON_FONCTIONNEL",
  },
  // Aucune donnée facultative renseignée.
  4: {
    brand: null,
    model: null,
    barcode: null,
    location: null,
    purchaseDate: null,
    purchasePrice: null,
    warrantyEndDate: null,
    supplierId: null,
    supplier: null,
    commissionedAt: null,
  },
  // Accents, symboles et émoji dans les notes ; garantie expirée.
  6: { notes: "Étiquette décollée – à réimprimer ✔ (n° « Ñandú-7 », côté droit) 🔧", warrantyEndDate: ago(45) },
  // Image absente mais prix très élevé (alignement des montants).
  8: { purchasePrice: 124_500_000 },
};

export const buildEquipments = (): Equipment[] =>
  Array.from({ length: EQUIPMENT_COUNT }, (_, i) => {
    const n = i + 1;
    return { ...build(n), ...(OVERRIDES[n] ?? {}) };
  });
