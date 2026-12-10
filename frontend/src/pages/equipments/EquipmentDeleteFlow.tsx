import { useState } from "react";
import { useAssignments } from "../../data/providers";
import type { Equipment } from "../../data/types";
import { EquipmentDeleteDialog, type DeleteOutcome } from "./EquipmentDeleteDialog";
import { useEquipmentActions } from "./equipmentActions";

/**
 * Suppression / retrait d'un équipement, de bout en bout, pour la liste et la fiche : lit l'historique des affectations
 * (pour savoir s'il faut supprimer ou retirer), exécute l'action (réelle en mode `api`, simulée en `mock`) et explique les
 * refus de l'API dans la boîte de dialogue plutôt que de la fermer :
 *  - `EQUIPMENT_HAS_ACTIVE_ASSIGNMENT` : l'équipement est affecté, on propose le retour ;
 *  - `EQUIPMENT_HAS_HISTORY` : la suppression est impossible, on propose le retrait du parc.
 */
export function EquipmentDeleteFlow({
  equipment,
  onClose,
  onReturn,
  onDone,
}: {
  equipment: Equipment;
  onClose: () => void;
  onReturn: () => void;
  /** Action réussie : à l'appelant d'afficher le message et de naviguer. */
  onDone: (outcome: DeleteOutcome) => void;
}) {
  const assignments = useAssignments({ equipmentId: equipment.id, limit: 100 });
  const { remove, retire } = useEquipmentActions();
  const [forceBlocked, setForceBlocked] = useState(false);
  const [forceRetire, setForceRetire] = useState(false);
  const [failure, setFailure] = useState<{ title: string; detail?: string } | null>(null);

  const history = assignments.data?.items ?? [];
  const checking = assignments.status === "loading";
  const holder = history.find((a) => a.status === "ACTIVE")?.assigneeName ?? null;
  const busy = remove.pending || retire.pending;

  async function confirm(outcome: DeleteOutcome) {
    setFailure(null);
    const result = outcome === "retired" ? await retire.run(equipment) : await remove.run(equipment);
    if (result.ok) {
      onDone(outcome);
      return;
    }
    const { code } = result.error;
    if (code === "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT" || code === "EQUIPMENT_ASSIGNED") setForceBlocked(true);
    else if (code === "EQUIPMENT_HAS_HISTORY") setForceRetire(true);
    else if (result.error.status === 403) setFailure({ title: "Action non autorisée", detail: "Votre rôle ne permet pas cette opération." });
    else if (result.error.status === 404) setFailure({ title: "Équipement introuvable", detail: "Il a peut-être déjà été supprimé. Rechargez la liste." });
    else if (result.error.code === "NETWORK_ERROR") setFailure({ title: "Serveur injoignable", detail: "Vérifiez votre connexion puis réessayez." });
    else setFailure({ title: "L'opération n'a pas pu être effectuée", detail: "Réessayez dans un instant." });
  }

  return (
    <EquipmentDeleteDialog
      equipment={equipment}
      hasHistory={history.length > 0}
      holder={holder}
      checking={checking}
      busy={busy}
      error={failure}
      forceBlocked={forceBlocked}
      forceRetire={forceRetire}
      onClose={onClose}
      onReturn={onReturn}
      onDone={(outcome) => void confirm(outcome)}
    />
  );
}
