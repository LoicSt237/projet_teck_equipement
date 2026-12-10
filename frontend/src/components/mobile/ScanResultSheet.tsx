import { useRef, type MouseEvent, type PointerEvent } from "react";
import { CircleCheck, CircleX, Info, OctagonAlert, WifiOff, X, type LucideIcon } from "lucide-react";
import { StatusBadge, type BadgeTone } from "../ui/Badge";
import { buttonClasses } from "../ui/Button";
import { cn } from "../ui/cn";
import { EQUIPMENT_CONDITION_LABELS, toBadgeStatus } from "../../data/labels";
import type { ApiEquipmentStatus, EquipmentCondition } from "../../data/types";

/** Issues possibles d'un scan, de la plus fréquente à la plus rare. */
export type ScanOutcome = "found" | "verified" | "already" | "outside" | "closed" | "unknown" | "error";

/** Ce que la feuille montre d'un équipement : de quoi décider sur place, rien de plus. */
export interface ScanSummary {
  name: string;
  inventoryNumber: string;
  status: ApiEquipmentStatus;
  condition: EquipmentCondition;
  holder: string | null;
  location: string | null;
}

interface OutcomeStyle {
  tone: BadgeTone;
  icon: LucideIcon;
  title: string;
  /** Les erreurs sont annoncées tout de suite (`alert`), les succès poliment (`status`). */
  urgent: boolean;
}

/** Chaque issue = couleur ET icône ET titre : la couleur ne porte jamais seule le sens. */
export const OUTCOMES: Record<ScanOutcome, OutcomeStyle> = {
  found: { tone: "info", icon: Info, title: "Équipement identifié", urgent: false },
  verified: { tone: "success", icon: CircleCheck, title: "Équipement vérifié", urgent: false },
  already: { tone: "info", icon: Info, title: "Déjà vérifié", urgent: false },
  outside: { tone: "danger", icon: CircleX, title: "Hors campagne", urgent: true },
  closed: { tone: "danger", icon: OctagonAlert, title: "Campagne clôturée", urgent: true },
  unknown: { tone: "danger", icon: CircleX, title: "Équipement introuvable", urgent: true },
  error: { tone: "danger", icon: WifiOff, title: "Serveur injoignable", urgent: true },
};

const toneBar: Record<BadgeTone, string> = {
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  neutral: "bg-text-muted",
};
const toneText: Record<BadgeTone, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  neutral: "text-text-muted",
};

/** Glisser la poignée de cette distance (px) vers le bas ferme la feuille. */
const SWIPE_CLOSE_PX = 56;

export interface ScanResultSheetProps {
  outcome: ScanOutcome;
  equipment?: ScanSummary;
  /** Phrase d'explication de l'issue (« INV-0042 ne fait pas partie de cette campagne »). */
  message?: string;
  /** Adresse de la fiche complète. */
  openHref?: string;
  onOpen?: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * Feuille de résultat d'un scan, ancrée en bas de l'écran. Elle ne couvre pas le cadre de visée (hauteur réduite) et le scanner reste
 * prêt pour le suivant. Se ferme par la croix, par un glissement vers le bas de la poignée, ou après traitement par l'écran.
 */
export function ScanResultSheet({ outcome, equipment, message, openHref, onOpen, onDismiss, className }: ScanResultSheetProps) {
  const style = OUTCOMES[outcome];
  const Icon = style.icon;
  const drag = useRef<number | null>(null);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = event.clientY;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current !== null && event.clientY - drag.current > SWIPE_CLOSE_PX) {
      drag.current = null;
      onDismiss();
    }
  };
  const end = () => {
    drag.current = null;
  };
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpen();
  };

  return (
    <section
      role={style.urgent ? "alert" : "status"}
      aria-label={`Résultat du scan : ${style.title}`}
      className={cn("relative overflow-hidden rounded-t-lg border border-b-0 border-border bg-surface-raised shadow-lg", className)}
    >
      <div aria-hidden="true" className={cn("absolute inset-x-0 top-0 h-1", toneBar[style.tone])} />
      <div className="touch-none px-4 pb-1 pt-3" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-border-strong" />
      </div>
      <div className="flex items-start gap-3 px-4 pb-4">
        <Icon className={cn("mt-0.5 size-6 shrink-0", toneText[style.tone])} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className={cn("text-body-lg font-semibold", toneText[style.tone])}>{style.title}</p>
          {message && <p className="mt-0.5 text-body text-text [overflow-wrap:anywhere]">{message}</p>}
          {equipment && (
            <div className="mt-2">
              <p className="font-mono text-label-mono text-text-muted">{equipment.inventoryNumber}</p>
              <h2 className="line-clamp-2 text-h3 text-text [overflow-wrap:anywhere]">{equipment.name}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusBadge status={toBadgeStatus(equipment.status)} />
                <span className="text-body text-text-muted">{EQUIPMENT_CONDITION_LABELS[equipment.condition]}</span>
              </div>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
                <dt className="text-text-muted">Détenteur</dt>
                <dd className="text-text [overflow-wrap:anywhere]">{equipment.holder ?? "Personne (non affecté)"}</dd>
                <dt className="text-text-muted">Lieu</dt>
                <dd className="text-text [overflow-wrap:anywhere]">{equipment.location ?? "Non renseigné"}</dd>
              </dl>
            </div>
          )}
          {openHref && equipment && (
            <a href={openHref} onClick={open} className={cn(buttonClasses("primary", "md"), "mt-3 w-full")}>
              Ouvrir la fiche complète
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fermer le résultat"
          className="-mr-2 -mt-1 flex min-h-touch min-w-touch items-center justify-center rounded-md text-text-muted hover:bg-surface-sunken hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
