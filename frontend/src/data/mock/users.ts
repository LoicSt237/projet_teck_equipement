import type { Role, User } from "../types";
import { ago, uid } from "./helpers";
import { departmentNameOf, positionNameOf } from "./organization";

interface UserSeed {
  n: number;
  firstName: string;
  lastName: string;
  role: Role;
  departmentN: number | null;
  positionN: number | null;
  phone?: string | null;
  country?: string | null;
  isActive?: boolean;
}

const SEEDS: UserSeed[] = [
  { n: 1, firstName: "Awa", lastName: "Diallo", role: "EMPLOYE", departmentN: 1, positionN: 1, phone: "+237 677 12 34 56", country: "Cameroun" },
  { n: 2, firstName: "Jean-Marc", lastName: "Nkoulou", role: "ADMIN", departmentN: 1, positionN: 2, phone: "+237 699 45 12 08", country: "Cameroun" },
  { n: 3, firstName: "Fatou", lastName: "Sow", role: "RESPONSABLE", departmentN: 3, positionN: 7, phone: "+221 77 456 12 90", country: "Sénégal" },
  { n: 4, firstName: "Paul", lastName: "Mbarga", role: "AUDITEUR", departmentN: 5, positionN: 9, phone: null, country: "Cameroun" },
  { n: 5, firstName: "Mariam", lastName: "Traoré", role: "EMPLOYE", departmentN: 2, positionN: 4, phone: "+223 70 12 45 67", country: "Mali" },
  { n: 6, firstName: "Ibrahim", lastName: "Kamga", role: "EMPLOYE", departmentN: 1, positionN: 1, phone: "+237 650 33 21 74", country: "Cameroun" },
  { n: 7, firstName: "Estelle", lastName: "Ndzana", role: "EMPLOYE", departmentN: 4, positionN: 8, phone: "+237 691 08 77 30", country: "Cameroun" },
  { n: 8, firstName: "Samuel", lastName: "Etoundi", role: "RESPONSABLE", departmentN: 1, positionN: 3, phone: "+237 677 90 11 22", country: "Cameroun" },
  { n: 9, firstName: "Grâce", lastName: "Tchoumi", role: "EMPLOYE", departmentN: 2, positionN: 5, phone: null, country: "Cameroun" },
  // Cas limite : compte désactivé.
  { n: 10, firstName: "Olivier", lastName: "Fotso", role: "EMPLOYE", departmentN: 3, positionN: 6, phone: "+237 655 41 09 18", country: "Cameroun", isActive: false },
  // Cas limite : noms très longs, aucun rattachement, aucune coordonnée.
  { n: 11, firstName: "Marie-Charlotte", lastName: "Ngo Bayiha-Ndongo épouse Atangana", role: "EMPLOYE", departmentN: null, positionN: null, phone: null, country: null },
  { n: 12, firstName: "Yacouba", lastName: "Coulibaly", role: "EMPLOYE", departmentN: 3, positionN: 6, phone: "+225 07 12 34 56 78", country: "Côte d'Ivoire" },
  { n: 13, firstName: "Chantal", lastName: "Ebong", role: "EMPLOYE", departmentN: 6, positionN: 10, phone: "+237 677 55 66 77", country: "Cameroun" },
  { n: 14, firstName: "Aïssatou", lastName: "Bâ", role: "EMPLOYE", departmentN: 6, positionN: 11, phone: "+221 76 321 45 67", country: "Sénégal" },
];

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.|\.$/g, "");

export function buildUsers(): User[] {
  return SEEDS.map((s) => ({
    id: uid("user", s.n),
    email: `${slug(s.firstName)}.${slug(s.lastName).slice(0, 24)}@equipcore.example`,
    role: s.role,
    isActive: s.isActive ?? true,
    firstName: s.firstName,
    lastName: s.lastName,
    phone: s.phone ?? null,
    country: s.country ?? null,
    departmentId: s.departmentN ? uid("department", s.departmentN) : null,
    positionId: s.positionN ? uid("position", s.positionN) : null,
    createdAt: ago(300 - s.n * 12),
    updatedAt: ago(10 + s.n),
    department: s.departmentN ? { id: uid("department", s.departmentN), name: departmentNameOf(s.departmentN) } : null,
    position: s.positionN ? { id: uid("position", s.positionN), name: positionNameOf(s.positionN) } : null,
    avatarUrl: null,
  }));
}

/** Nombre d'utilisateurs par numéro de département, pour les compteurs de buildDepartments. */
export function userCountByDepartmentN(): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const s of SEEDS) if (s.departmentN) counts[s.departmentN] = (counts[s.departmentN] ?? 0) + 1;
  return counts;
}

export const userDisplayName = (u: Pick<User, "firstName" | "lastName">) => `${u.firstName} ${u.lastName}`;
