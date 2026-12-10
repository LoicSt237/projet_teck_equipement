import bcrypt from "bcrypt";
import type { EquipmentStatus, Prisma, Role } from "@prisma/client";
import { prisma, type Db } from "../db/client";

/**
 * Jeu de données de DÉMONSTRATION pour le développement local (liaison frontend / API).
 * Idempotent : chaque enregistrement est retrouvé par sa clé naturelle (e-mail, nom, numéro de série, titre) et n'est
 * créé que s'il manque ; un second passage ne change rien. Refuse de s'exécuter en production : les mots de passe
 * de démonstration sont connus et ne doivent jamais exister sur un environnement réel.
 */

export const DEMO_PASSWORD_DEFAULT = "Demo!2026pass";

export const DEMO_USERS: ReadonlyArray<{ email: string; role: Role; firstName: string; lastName: string; department: string }> = [
  { email: "admin@demo.local", role: "ADMIN", firstName: "Awa", lastName: "Diallo", department: "Direction" },
  { email: "responsable@demo.local", role: "RESPONSABLE", firstName: "Moussa", lastName: "Traoré", department: "Informatique" },
  { email: "auditeur@demo.local", role: "AUDITEUR", firstName: "Fatou", lastName: "Camara", department: "Finance" },
  { email: "employe@demo.local", role: "EMPLOYE", firstName: "Ibrahim", lastName: "Konaté", department: "Informatique" },
  { email: "employe2@demo.local", role: "EMPLOYE", firstName: "Aïcha", lastName: "Sow", department: "Ressources humaines" },
  { email: "employe3@demo.local", role: "EMPLOYE", firstName: "Samuel", lastName: "Mensah", department: "Logistique" },
];

const DEPARTMENTS = [
  { name: "Direction", positions: ["Directeur général", "Assistant de direction"] },
  { name: "Informatique", positions: ["Administrateur systèmes", "Développeur", "Technicien support"] },
  { name: "Finance", positions: ["Comptable", "Contrôleur de gestion"] },
  { name: "Ressources humaines", positions: ["Chargé de recrutement"] },
  { name: "Logistique", positions: ["Magasinier", "Responsable logistique"] },
];

const CATEGORIES = [
  { name: "Ordinateurs portables", description: "Postes de travail mobiles" },
  { name: "Écrans", description: "Moniteurs et écrans de salle" },
  { name: "Serveurs", description: "Serveurs physiques et baies" },
  { name: "Réseau", description: "Commutateurs, routeurs et bornes" },
  { name: "Téléphonie", description: "Téléphones fixes et mobiles" },
  { name: "Périphériques", description: "Claviers, souris, casques" },
];

const SUPPLIERS = [
  { name: "Dell Technologies", email: "ventes@dell.example", contact: "Service entreprises" },
  { name: "HP Afrique", email: "pro@hp.example", contact: "Compte grands comptes" },
  { name: "Cisco Partenaire", email: "reseau@cisco.example", contact: "Équipe réseau" },
  { name: "Logitech Pro", email: "b2b@logitech.example", contact: "Ventes B2B" },
];

/** Modèles d'équipements : catégorie, marque, modèle et nom d'affichage. */
const MODELS = [
  { category: "Ordinateurs portables", supplier: "Dell Technologies", brand: "Dell", model: "Latitude 7440", label: "Portable Dell Latitude" },
  { category: "Ordinateurs portables", supplier: "HP Afrique", brand: "HP", model: "EliteBook 840", label: "Portable HP EliteBook" },
  { category: "Écrans", supplier: "Dell Technologies", brand: "Dell", model: "U2723QE", label: "Écran Dell UltraSharp" },
  { category: "Serveurs", supplier: "Dell Technologies", brand: "Dell", model: "PowerEdge R650", label: "Serveur PowerEdge" },
  { category: "Réseau", supplier: "Cisco Partenaire", brand: "Cisco", model: "Catalyst 9200", label: "Commutateur Cisco" },
  { category: "Téléphonie", supplier: "HP Afrique", brand: "Poly", model: "VVX 450", label: "Téléphone Poly" },
  { category: "Périphériques", supplier: "Logitech Pro", brand: "Logitech", model: "MX Keys", label: "Clavier Logitech" },
];

/** Statuts répartis sur les 60 équipements : la majorité disponible ou affectée, quelques cas particuliers. */
function statusFor(index: number): EquipmentStatus {
  if (index % 11 === 0) return "IN_MAINTENANCE";
  if (index % 17 === 0) return "RETIRED";
  if (index % 13 === 0) return "A_COMPLETER";
  if (index % 3 === 0) return "ASSIGNED";
  return "AVAILABLE";
}

const EQUIPMENT_COUNT = 60;
const DAY = 86_400_000;
/** Ancre fixe des dates : les équipements s'étalent sur les 18 mois précédents, sans dépendre de l'horloge du seed. */
const ANCHOR = Date.UTC(2026, 9, 1);

export interface SeedSummary {
  created: { users: number; equipments: number; assignments: number; inventories: number; auditLogs: number };
  password: string;
}

export async function seedDemo(db: Db, env: NodeJS.ProcessEnv): Promise<SeedSummary> {
  if (env.NODE_ENV === "production") {
    throw new Error("Seed de démonstration refusé : NODE_ENV=production (les comptes de démonstration ne doivent jamais exister en production)");
  }
  const password = env.DEMO_PASSWORD?.trim() || DEMO_PASSWORD_DEFAULT;
  if (password.length < 8) throw new Error("DEMO_PASSWORD doit contenir au moins 8 caractères");
  const rounds = Math.min(14, Math.max(4, Number(env.BCRYPT_ROUNDS) || 10));
  const created = { users: 0, equipments: 0, assignments: 0, inventories: 0, auditLogs: 0 };

  // Organisation
  const departmentId = new Map<string, string>();
  const positionId = new Map<string, string>();
  for (const d of DEPARTMENTS) {
    const dept = await db.department.upsert({ where: { name: d.name }, update: {}, create: { name: d.name, description: `Département ${d.name}` } });
    departmentId.set(d.name, dept.id);
    for (const p of d.positions) {
      const pos = await db.position.upsert({
        where: { departmentId_name: { departmentId: dept.id, name: p } },
        update: {},
        create: { name: p, departmentId: dept.id },
      });
      positionId.set(`${d.name}/${p}`, pos.id);
    }
  }

  // Comptes : un par rôle au minimum
  const passwordHash = await bcrypt.hash(password, rounds);
  const userId = new Map<string, string>();
  for (const u of DEMO_USERS) {
    const existing = await db.user.findUnique({ where: { email: u.email }, select: { id: true } });
    if (existing) {
      userId.set(u.email, existing.id);
      continue;
    }
    const firstPosition = DEPARTMENTS.find((d) => d.name === u.department)!.positions[0];
    const user = await db.user.create({
      data: {
        email: u.email,
        passwordHash,
        role: u.role,
        firstName: u.firstName,
        lastName: u.lastName,
        departmentId: departmentId.get(u.department),
        positionId: positionId.get(`${u.department}/${firstPosition}`),
      },
    });
    userId.set(u.email, user.id);
    created.users += 1;
  }
  const admin = userId.get("admin@demo.local")!;
  const holders = DEMO_USERS.filter((u) => u.role === "EMPLOYE").map((u) => userId.get(u.email)!);

  // Catalogue
  const categoryId = new Map<string, string>();
  for (const c of CATEGORIES) {
    const nameKey = c.name.trim().toLowerCase();
    const row = await db.category.upsert({ where: { nameKey }, update: {}, create: { name: c.name, nameKey, description: c.description } });
    categoryId.set(c.name, row.id);
  }
  const supplierId = new Map<string, string>();
  for (const s of SUPPLIERS) {
    const row = await db.supplier.upsert({ where: { name: s.name }, update: {}, create: s });
    supplierId.set(s.name, row.id);
  }

  // Équipements : dates d'ajout étalées pour que le tri et le filtre de période aient de quoi travailler
  const equipmentIds: Array<{ id: string; status: EquipmentStatus; createdAt: Date; fresh: boolean }> = [];
  for (let i = 1; i <= EQUIPMENT_COUNT; i += 1) {
    const m = MODELS[i % MODELS.length];
    const serialNumber = `DEMO-${String(i).padStart(4, "0")}`;
    const status = statusFor(i);
    const createdAt = new Date(ANCHOR - (EQUIPMENT_COUNT - i) * 9 * DAY);
    const existing = await db.equipment.findUnique({ where: { serialNumber }, select: { id: true, status: true, createdAt: true } });
    if (existing) {
      equipmentIds.push({ id: existing.id, status: existing.status, createdAt: existing.createdAt, fresh: false });
      continue;
    }
    const row = await db.equipment.create({
      data: {
        name: `${m.label} ${String(i).padStart(2, "0")}`,
        serialNumber,
        categoryId: categoryId.get(m.category)!,
        supplierId: supplierId.get(m.supplier),
        brand: m.brand,
        model: m.model,
        location: ["Siège - Étage 1", "Siège - Étage 2", "Entrepôt", "Salle serveurs"][i % 4],
        purchaseDate: new Date(createdAt.getTime() - 30 * DAY),
        purchasePrice: String(300 + ((i * 137) % 2200)),
        warrantyEndDate: new Date(createdAt.getTime() + 700 * DAY),
        status,
        condition: status === "IN_MAINTENANCE" ? "NON_FONCTIONNEL" : "FONCTIONNEL",
        commissionedAt: status === "A_COMPLETER" ? null : createdAt,
        decommissionedAt: status === "RETIRED" ? new Date(ANCHOR - 20 * DAY) : null,
        createdAt,
      },
    });
    created.equipments += 1;
    equipmentIds.push({ id: row.id, status, createdAt, fresh: true });
  }

  // Affectations : active pour chaque équipement « affecté », historique pour quelques équipements disponibles
  for (let i = 0; i < equipmentIds.length; i += 1) {
    const e = equipmentIds[i];
    if (!e.fresh) continue;
    const holder = holders[i % holders.length];
    if (e.status === "ASSIGNED") {
      await db.assignment.create({
        data: {
          equipmentId: e.id,
          assigneeType: "USER",
          assigneeId: holder,
          status: "ACTIVE",
          assignedAt: new Date(e.createdAt.getTime() + 3 * DAY),
          conditionOnAssign: "Bon état",
          assignedById: admin,
        },
      });
      created.assignments += 1;
    } else if (e.status === "AVAILABLE" && i % 4 === 0) {
      const assignedAt = new Date(e.createdAt.getTime() + 2 * DAY);
      const returnedAt = new Date(assignedAt.getTime() + 40 * DAY);
      const assignment = await db.assignment.create({
        data: { equipmentId: e.id, assigneeType: "USER", assigneeId: holder, status: "RETURNED", assignedAt, endedAt: returnedAt, assignedById: admin },
      });
      await db.return.create({ data: { assignmentId: assignment.id, condition: "GOOD", returnedAt, returnedById: admin, notes: "Retour sans incident" } });
      created.assignments += 1;
    }
  }

  // Inventaire de démonstration
  const inventoryTitle = "Inventaire annuel de démonstration";
  if (!(await db.inventory.findFirst({ where: { title: inventoryTitle }, select: { id: true } }))) {
    const sample = equipmentIds.filter((e) => e.status !== "RETIRED").slice(0, 20);
    await db.inventory.create({
      data: {
        title: inventoryTitle,
        status: "IN_PROGRESS",
        createdById: admin,
        startedAt: new Date(ANCHOR - 5 * DAY),
        items: {
          create: sample.map((e, index) => ({
            equipmentId: e.id,
            found: index < 8,
            checkedAt: index < 8 ? new Date(ANCHOR - 4 * DAY) : null,
            note: index === 3 ? "Étiquette décollée" : null,
          })),
        },
      },
    });
    created.inventories += 1;
  }

  // Journal d'audit : quelques entrées marquées demo, ajoutées une seule fois
  const marker: Prisma.AuditLogWhereInput = { metadata: { path: ["demo"], equals: true } };
  if ((await db.auditLog.count({ where: marker })) === 0) {
    const entries = [
      { action: "USER_CREATED", module: "users", entity: "User" },
      { action: "EQUIPMENT_CREATED", module: "equipment", entity: "Equipment" },
      { action: "ASSIGNMENTS_CREATED", module: "assignments", entity: "Assignment" },
      { action: "ASSIGNMENT_RETURNED", module: "assignments", entity: "Assignment" },
      { action: "INVENTORY_CREATED", module: "inventories", entity: "Inventory" },
      { action: "USER_LOGIN_FAILED", module: "auth", entity: "User" },
    ];
    await db.auditLog.createMany({
      data: entries.map((e, index) => ({
        ...e,
        actorId: admin,
        actorName: "Awa Diallo",
        metadata: { demo: true },
        createdAt: new Date(Date.now() - index * 3_600_000),
      })),
    });
    created.auditLogs += entries.length;
  }

  return { created, password };
}

if (require.main === module) {
  if (process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(".env");
    } catch {
      /* pas de fichier .env : la variable d'environnement doit déjà être définie */
    }
  }
  seedDemo(prisma, process.env)
    .then((summary) => {
      const c = summary.created;
      console.info(
        `Seed de démonstration terminé : ${c.users} compte(s), ${c.equipments} équipement(s), ${c.assignments} affectation(s), ${c.inventories} inventaire(s), ${c.auditLogs} entrée(s) d'audit créés.`,
      );
      console.info(`Comptes : ${DEMO_USERS.map((u) => u.email).join(", ")} - mot de passe : ${summary.password}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
