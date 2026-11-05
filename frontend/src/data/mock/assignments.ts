import type { Assignment, AssigneeType, Equipment, ReturnCondition, User } from "../types";
import { ago, inDays, uid } from "./helpers";
import { departmentNameOf, positionNameOf } from "./organization";
import { userDisplayName } from "./users";

/** Numéros des départements / postes existants (hors département fermé n° 7). */
const DEPARTMENT_NS = [1, 2, 3, 4, 5, 6];
const POSITION_NS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

interface Ctx {
  equipments: Equipment[];
  users: User[];
}

/** Bénéficiaire déterministe d'un équipement : surtout des utilisateurs actifs, parfois un département ou un poste. */
function assigneeFor(n: number, ctx: Ctx): { type: AssigneeType; id: string; name: string } {
  const active = ctx.users.filter((u) => u.isActive);
  if (n % 5 === 4) {
    const dn = DEPARTMENT_NS[n % DEPARTMENT_NS.length];
    return { type: "DEPARTMENT", id: uid("department", dn), name: departmentNameOf(dn) };
  }
  if (n % 7 === 3) {
    const pn = POSITION_NS[n % POSITION_NS.length];
    return { type: "POSITION", id: uid("position", pn), name: positionNameOf(pn) };
  }
  const user = active[n % active.length];
  return { type: "USER", id: user.id, name: userDisplayName(user) };
}

const CONDITIONS_ON_ASSIGN = ["Bon état", "Neuf, emballage d'origine", "Quelques rayures sur le capot", null, null];

/**
 * Affectations cohérentes avec les statuts : un équipement ASSIGNED a exactement une affectation EN COURS ;
 * les autres peuvent avoir un historique (RETURNED / TRANSFERRED) mais jamais d'affectation en cours.
 */
export function buildAssignments(ctx: Ctx): Assignment[] {
  const rows: Assignment[] = [];
  let seq = 0;
  let returnSeq = 0;
  const actors = ctx.users.filter((u) => u.role === "ADMIN" || u.role === "RESPONSABLE");

  const base = (eq: Equipment, n: number, who: { type: AssigneeType; id: string; name: string }, assignedDaysAgo: number) => {
    seq += 1;
    const actor = actors[n % actors.length];
    return {
      id: uid("assignment", seq),
      equipmentId: eq.id,
      assigneeType: who.type,
      assigneeId: who.id,
      assignedAt: ago(assignedDaysAgo),
      conditionOnAssign: CONDITIONS_ON_ASSIGN[n % CONDITIONS_ON_ASSIGN.length],
      notes: null as string | null,
      assignedById: actor.id,
      createdAt: ago(assignedDaysAgo),
      equipmentName: eq.name,
      serialNumber: eq.serialNumber,
      assigneeName: who.name,
    };
  };

  ctx.equipments.forEach((eq, index) => {
    const n = index + 1;

    // Historique : un retour ou un transfert antérieur pour certains équipements.
    if (n % 3 === 0 && eq.status !== "A_COMPLETER") {
      const who = assigneeFor(n + 11, ctx);
      const startedDaysAgo = 200 + (n % 120);
      const condition: ReturnCondition = n % 12 === 0 ? "DAMAGED" : "GOOD";
      const endedDaysAgo = 60 + (n % 50);
      const a = base(eq, n, who, startedDaysAgo);
      returnSeq += 1;
      rows.push({
        ...a,
        status: "RETURNED",
        expectedReturnAt: ago(endedDaysAgo + 5),
        endedAt: ago(endedDaysAgo),
        updatedAt: ago(endedDaysAgo),
        returnRecord: {
          id: uid("returnRecord", returnSeq),
          assignmentId: a.id,
          condition,
          notes: condition === "DAMAGED" ? "Écran fissuré au retour, déclaré par l'utilisateur." : null,
          returnedAt: ago(endedDaysAgo),
          returnedById: a.assignedById,
        },
      });
    }
    if (n % 4 === 1 && eq.status === "ASSIGNED") {
      const who = assigneeFor(n + 5, ctx);
      const a = base(eq, n, who, 150 + (n % 60));
      rows.push({ ...a, status: "TRANSFERRED", expectedReturnAt: null, endedAt: ago(70 + (n % 20)), updatedAt: ago(70 + (n % 20)), returnRecord: null });
    }

    // Affectation en cours.
    if (eq.status === "ASSIGNED") {
      const who = assigneeFor(n, ctx);
      const a = base(eq, n, who, 5 + ((n * 3) % 65));
      rows.push({
        ...a,
        status: "ACTIVE",
        // Prêt court pour certains matériels ; la date prévue est parfois déjà dépassée.
        expectedReturnAt: n % 6 === 0 ? inDays((n % 40) - 15) : null,
        notes: n === 4 ? "Prêt pour la mission de terrain, retour avec le chargeur et la sacoche." : null,
        endedAt: null,
        updatedAt: ago(n % 20),
        returnRecord: null,
      });
    }
  });

  // Les plus récentes d'abord, comme la liste de l'API (tri par défaut desc).
  return rows.sort((x, y) => (x.assignedAt < y.assignedAt ? 1 : -1));
}
