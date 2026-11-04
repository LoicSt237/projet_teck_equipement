import type { LucideIcon } from "lucide-react";
import { Archive, CheckCircle2, CircleDashed, Info, OctagonAlert, TriangleAlert, UserCheck, Wrench } from "lucide-react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-text-muted/12 text-text-muted",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/12 text-danger",
  info: "bg-info/12 text-info",
};

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: LucideIcon;
  children: string;
  /** Rend l'étiquette en police technique (identifiants, codes). */
  mono?: boolean;
  className?: string;
}

/** Étiquette de statut : la signification passe par le texte et l'icône, jamais par la couleur seule. */
export function Badge({ tone = "neutral", icon: Icon, children, mono, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-caption font-medium",
        mono && "font-mono text-label-mono",
        tones[tone],
        className,
      )}
    >
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

export type EquipmentStatus = "available" | "assigned" | "maintenance" | "lost" | "retired" | "incomplete";

const statuses: Record<EquipmentStatus, { label: string; tone: BadgeTone; icon: LucideIcon }> = {
  available: { label: "Disponible", tone: "success", icon: CheckCircle2 },
  assigned: { label: "Affecté", tone: "info", icon: UserCheck },
  maintenance: { label: "En maintenance", tone: "warning", icon: Wrench },
  lost: { label: "Perdu", tone: "danger", icon: OctagonAlert },
  retired: { label: "Réformé", tone: "neutral", icon: Archive },
  incomplete: { label: "À compléter", tone: "warning", icon: CircleDashed },
};

export function StatusBadge({ status, className }: { status: EquipmentStatus; className?: string }) {
  const s = statuses[status];
  return (
    <Badge tone={s.tone} icon={s.icon} className={className}>
      {s.label}
    </Badge>
  );
}

export const statusLabel = (status: EquipmentStatus) => statuses[status].label;

/** Icônes génériques de ton, utiles pour les bannières et notifications. */
export const toneIcons: Record<BadgeTone, LucideIcon> = {
  neutral: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: OctagonAlert,
  info: Info,
};
