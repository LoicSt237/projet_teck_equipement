import { z } from "zod";
import { AppError } from "../../shared/errors";
import { formatInventoryNumber } from "../../shared/inventory-number";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { AssignmentsService } from "../assignments";
import type { EquipmentService } from "../equipment";

export interface PublicSheetDeps {
  equipment: Pick<EquipmentService, "statusPort">;
  assignments: Pick<AssignmentsService, "currentAssignees">;
  storage: FileStorage;
}

const uuid = z.string().uuid();

/** Une seule réponse pour un identifiant inconnu ET pour un identifiant mal formé : rien ne se devine. */
const notFound = () => AppError.notFound("PUBLIC_SHEET_NOT_FOUND", "Fiche introuvable");

/** Forme exacte de la fiche : tout champ ajouté plus tard à l'équipement reste privé tant qu'il n'est pas listé ici. */
export interface PublicSheet {
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  serialNumber: string;
  inventoryNumber: string;
  barcode: string | null;
  status: string;
  condition: string;
  location: string | null;
  imageUrl: string | null;
  commissionedAt: Date | null;
  decommissionedAt: Date | null;
  warrantyEndDate: Date | null;
  assignee: { type: string; name: string | null } | null;
}

export function createPublicSheetService({ equipment, assignments, storage }: PublicSheetDeps) {
  return {
    async get(rawId: string): Promise<PublicSheet> {
      const parsed = uuid.safeParse(rawId);
      if (!parsed.success) throw notFound();

      const [item] = await equipment.statusPort.findByIds([parsed.data]);
      if (!item) throw notFound();

      const holder = (await assignments.currentAssignees([item.id])).get(item.id);
      // Construction champ par champ (liste blanche) : surtout pas de `...item`.
      return {
        name: item.name,
        category: item.category.name,
        brand: item.brand,
        model: item.model,
        serialNumber: item.serialNumber,
        inventoryNumber: formatInventoryNumber(item.inventorySeq),
        barcode: item.barcode,
        status: item.status,
        condition: item.condition,
        location: item.location,
        imageUrl: item.imageKey ? storage.url(item.imageKey) : null,
        commissionedAt: item.commissionedAt,
        decommissionedAt: item.decommissionedAt,
        warrantyEndDate: item.warrantyEndDate,
        assignee: holder ? { type: holder.type, name: holder.name } : null,
      };
    },
  };
}

export type PublicSheetService = ReturnType<typeof createPublicSheetService>;
