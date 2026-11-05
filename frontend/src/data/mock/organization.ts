import type { Department, Position } from "../types";
import { ago, uid } from "./helpers";

interface DepartmentSeed {
  n: number;
  name: string;
  description: string | null;
  isActive?: boolean;
}

const DEPARTMENT_SEEDS: DepartmentSeed[] = [
  { n: 1, name: "Informatique", description: "Parc informatique, réseau et support aux utilisateurs." },
  { n: 2, name: "Comptabilité", description: "Comptabilité générale et suivi des immobilisations." },
  { n: 3, name: "Logistique", description: "Réception, stockage et mouvements du matériel." },
  { n: 4, name: "Ressources humaines", description: null },
  { n: 5, name: "Audit interne", description: "Contrôle des inventaires et de la traçabilité." },
  // Cas limite : nom très long.
  {
    n: 6,
    name: "Direction des systèmes d'information et de la transformation numérique des services déconcentrés",
    description: "Pilotage stratégique du système d'information, des projets de transformation et de la sécurité.",
  },
  // Cas limite : département inactif, sans description.
  { n: 7, name: "Archives (fermé)", description: null, isActive: false },
];

const POSITION_SEEDS: Array<{ n: number; departmentN: number; name: string; description?: string }> = [
  { n: 1, departmentN: 1, name: "Technicien support", description: "Premier niveau d'assistance." },
  { n: 2, departmentN: 1, name: "Administrateur systèmes" },
  { n: 3, departmentN: 1, name: "Responsable informatique" },
  { n: 4, departmentN: 2, name: "Comptable" },
  { n: 5, departmentN: 2, name: "Chef comptable" },
  { n: 6, departmentN: 3, name: "Magasinier" },
  { n: 7, departmentN: 3, name: "Responsable logistique" },
  { n: 8, departmentN: 4, name: "Gestionnaire RH" },
  { n: 9, departmentN: 5, name: "Auditeur interne" },
  { n: 10, departmentN: 6, name: "Chargé de mission transformation numérique et conduite du changement" },
  { n: 11, departmentN: 6, name: "Architecte logiciel" },
];

/** Nom d'un département / d'un poste par numéro de graine : source unique pour les utilisateurs rattachés. */
export const departmentNameOf = (n: number): string => DEPARTMENT_SEEDS.find((d) => d.n === n)!.name;
export const positionNameOf = (n: number): string => POSITION_SEEDS.find((p) => p.n === n)!.name;

const positionCountByDepartment = (departmentN: number) => POSITION_SEEDS.filter((p) => p.departmentN === departmentN).length;

/** Nombre d'utilisateurs rattachés : renseigné par users.ts pour garder l'ensemble cohérent. */
export function buildDepartments(userCountByDepartmentN: Record<number, number>): Department[] {
  return DEPARTMENT_SEEDS.map((d) => ({
    id: uid("department", d.n),
    name: d.name,
    description: d.description,
    isActive: d.isActive ?? true,
    createdAt: ago(400 - d.n * 10),
    updatedAt: ago(30 + d.n),
    _count: { positions: positionCountByDepartment(d.n), users: userCountByDepartmentN[d.n] ?? 0 },
  }));
}

export function buildPositions(): Position[] {
  return POSITION_SEEDS.map((p) => {
    const dept = DEPARTMENT_SEEDS.find((d) => d.n === p.departmentN)!;
    return {
      id: uid("position", p.n),
      name: p.name,
      description: p.description ?? null,
      departmentId: uid("department", p.departmentN),
      createdAt: ago(380 - p.n * 5),
      updatedAt: ago(20 + p.n),
      department: { id: uid("department", dept.n), name: dept.name },
    };
  });
}
