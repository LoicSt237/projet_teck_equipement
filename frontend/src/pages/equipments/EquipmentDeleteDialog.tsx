import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Overlay";
import type { Equipment } from "../../data/types";

export type DeleteOutcome = "deleted" | "retired";

/**
 * Suppression d'un équipement, avec les règles de l'API partagées par la fiche et la liste :
 * - affecté : refusée (`EQUIPMENT_HAS_ACTIVE_ASSIGNMENT`), on propose de le retourner d'abord ;
 * - déjà affecté par le passé : suppression impossible (`EQUIPMENT_HAS_HISTORY`), on le retire du parc (statut Retiré) ;
 * - sinon : suppression définitive, après confirmation.
 * Le focus initial est sur « Annuler » (action sûre).
 */
export function EquipmentDeleteDialog({
  equipment: e,
  hasHistory,
  holder,
  checking = false,
  busy = false,
  error,
  forceBlocked = false,
  forceRetire = false,
  onClose,
  onReturn,
  onDone,
}: {
  equipment: Equipment;
  /** Au moins une affectation, passée ou en cours : l'équipement ne peut alors plus être supprimé. */
  hasHistory: boolean;
  /** Nom du détenteur actuel, pour expliquer le refus. */
  holder: string | null;
  /** Vérification de l'historique en cours : on ne peut pas encore confirmer. */
  checking?: boolean;
  /** Envoi en cours : le bouton de confirmation est inactif. */
  busy?: boolean;
  /** Échec de l'envoi, expliqué dans la boîte de dialogue. */
  error?: { title: string; detail?: string } | null;
  /** L'API vient de refuser parce que l'équipement est affecté (état plus récent que l'écran). */
  forceBlocked?: boolean;
  /** L'API vient de refuser la suppression à cause de l'historique : seul le retrait du parc reste possible. */
  forceRetire?: boolean;
  onClose: () => void;
  /** Ouvre le retour de l'équipement (affiché seulement quand la suppression est refusée). */
  onReturn: () => void;
  /** L'utilisateur confirme l'action indiquée. */
  onDone: (outcome: DeleteOutcome) => void;
}) {
  const blocked = e.status === "ASSIGNED" || forceBlocked;
  const retire = e.status !== "RETIRED" && (hasHistory || forceRetire);
  return (
    <Modal
      open
      onClose={onClose}
      title={blocked ? "Suppression impossible" : retire ? `Retirer « ${e.name} » du parc ?` : `Supprimer « ${e.name} » (${e.serialNumber}) ?`}
      description={
        blocked
          ? `« ${e.name} » est affecté à ${holder ?? "son détenteur"}. Retournez-le d'abord ; vous pourrez ensuite le supprimer ou le retirer du parc.`
          : retire
            ? "Il figure dans l'historique des affectations : il ne peut pas être supprimé. Il sera marqué Retiré et restera consultable."
            : checking
              ? "Vérification de l'historique de l'équipement…"
              : "La fiche est supprimée définitivement."
      }
      footer={
        blocked ? (
          <>
            <Button variant="secondary" data-autofocus onClick={onClose}>
              Compris
            </Button>
            <Button onClick={onReturn}>Retourner l'équipement</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" data-autofocus onClick={onClose}>
              Annuler
            </Button>
            <Button variant="danger" loading={busy} disabled={checking} onClick={() => onDone(retire ? "retired" : "deleted")}>
              {retire ? "Retirer du parc" : "Supprimer l'équipement"}
            </Button>
          </>
        )
      }
    >
      {error && (
        <Alert tone="danger" title={error.title}>
          {error.detail}
        </Alert>
      )}
    </Modal>
  );
}
