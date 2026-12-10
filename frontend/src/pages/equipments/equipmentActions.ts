import { useCallback } from "react";
import { useMutation, type Mutation } from "../../api/useMutation";
import { invalidateResources } from "../../data/providers";
import type { ApiEquipmentStatus, Equipment } from "../../data/types";
import { useApi } from "../../session/SessionProvider";

/** Statuts qu'un utilisateur peut imposer à la main ; « Affecté » n'est atteint que par une affectation. */
export type ManualStatus = Exclude<ApiEquipmentStatus, "ASSIGNED">;

export interface EquipmentActions {
  /** Change le statut (mise en maintenance, remise en service). Refusé par l'API pour un équipement affecté. */
  changeStatus: Mutation<[Equipment, ManualStatus], void>;
  /** Marque l'équipement « Retiré » : il reste consultable avec son historique. */
  retire: Mutation<[Equipment], void>;
  /** Suppression définitive. Refusée par l'API si l'équipement est affecté ou a un historique. */
  remove: Mutation<[Equipment], void>;
}

/** Une fois l'équipement modifié, la liste et les fiches affichées doivent être relues. */
const refresh = () => invalidateResources("equipment");

/**
 * Actions sur un équipement. Mode `mock` : simulées (rien n'est modifié). Mode `api` : requêtes réelles, puis relecture des
 * écrans concernés. Les erreurs métier de l'API (`EQUIPMENT_ASSIGNED`, `EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`,
 * `EQUIPMENT_HAS_HISTORY`) remontent telles quelles dans `error.code` pour que l'écran les explique.
 */
export function useEquipmentActions(): EquipmentActions {
  const api = useApi();
  const changeStatus = useCallback(
    async (equipment: Equipment, status: ManualStatus) => {
      if (!api) return;
      await api.patch(`/equipments/${encodeURIComponent(equipment.id)}`, { status });
      refresh();
    },
    [api],
  );
  const retire = useCallback(
    async (equipment: Equipment) => {
      if (!api) return;
      await api.patch(`/equipments/${encodeURIComponent(equipment.id)}`, { status: "RETIRED" satisfies ApiEquipmentStatus });
      refresh();
    },
    [api],
  );
  const remove = useCallback(
    async (equipment: Equipment) => {
      if (!api) return;
      await api.delete(`/equipments/${encodeURIComponent(equipment.id)}`);
      refresh();
    },
    [api],
  );
  return { changeStatus: useMutation(changeStatus), retire: useMutation(retire), remove: useMutation(remove) };
}
