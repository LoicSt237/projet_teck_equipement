import { Check, CircleHelp, MapPin, X, type LucideIcon } from "lucide-react";
import { Badge, type BadgeTone } from "../ui/Badge";
import type { InventoryResult } from "../../data/types";

export interface ChecklistLine {
  id: string;
  inventoryNumber: string;
  name: string;
  result: InventoryResult;
  /** Localisation constatée, pour « Autre localisation ». */
  foundLocation?: string | null;
}

const STYLE: Record<InventoryResult, { tone: BadgeTone; icon: LucideIcon; label: string; order: number }> = {
  UNVERIFIED: { tone: "neutral", icon: CircleHelp, label: "À contrôler", order: 0 },
  NOT_FOUND: { tone: "danger", icon: X, label: "Introuvable", order: 1 },
  OTHER_LOCATION: { tone: "warning", icon: MapPin, label: "Autre localisation", order: 2 },
  VERIFIED: { tone: "success", icon: Check, label: "Vérifié", order: 3 },
};

/** Lignes d'une campagne pour le pointage à une main : ce qui reste à faire d'abord, un état en texte ET en icône sur chaque ligne. */
export function CampaignChecklist({ lines, label = "Équipements de la campagne" }: { lines: ChecklistLine[]; label?: string }) {
  const sorted = [...lines].sort((a, b) => STYLE[a.result].order - STYLE[b.result].order);
  return (
    <ul aria-label={label} className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
      {sorted.map((line) => {
        const s = STYLE[line.result];
        return (
          <li key={line.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0">
              <span className="block font-mono text-caption text-text-muted">{line.inventoryNumber}</span>
              <span className="block text-body text-text [overflow-wrap:anywhere]">{line.name}</span>
              {line.result === "OTHER_LOCATION" && line.foundLocation && <span className="block text-caption text-text-muted">Trouvé : {line.foundLocation}</span>}
            </span>
            <Badge tone={s.tone} icon={s.icon} className="shrink-0 whitespace-nowrap">
              {s.label}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}
