import { useCallback } from "react";
import { ApiError } from "../../api/http";
import { useMockData } from "../../data/providers";
import type { Equipment } from "../../data/types";
import type { ScannedTarget } from "../../lib/qr";
import { useApi } from "../../session/SessionProvider";

/**
 * Retrouve l'équipement désigné par un code lu : par identifiant (QR) ou par numéro d'inventaire (saisie, lecteur externe).
 * Renvoie null quand il n'existe pas ; toute autre erreur (réseau, serveur) est relancée pour que l'écran la distingue d'un
 * simple « introuvable ». En mode `mock`, lit les données fictives.
 */
export function useEquipmentLookup() {
  const api = useApi();
  const { db } = useMockData();
  return useCallback(
    async (target: ScannedTarget): Promise<Equipment | null> => {
      if (!api) {
        return db.equipments.find((e) => (target.kind === "id" ? e.id === target.id : e.inventoryNumber === target.number)) ?? null;
      }
      try {
        const path = target.kind === "id" ? `/equipments/${encodeURIComponent(target.id)}` : `/equipments/by-inventory-number/${encodeURIComponent(target.number)}`;
        return (await api.get<Equipment>(path)).data;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
        throw error;
      }
    },
    [api, db],
  );
}
