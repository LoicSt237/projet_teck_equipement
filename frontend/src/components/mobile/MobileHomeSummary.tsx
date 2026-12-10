import { ScanLine } from "lucide-react";
import { Badge } from "../ui/Badge";
import { buttonClasses } from "../ui/Button";
import { cn } from "../ui/cn";
import { formatNumber } from "../../lib/format";

export interface MobileHomeData {
  firstName: string;
  equipments: number;
  activeAssignments: number;
  campaignsInProgress: number;
  /** Absent pour un rôle qui ne lit pas les inventaires. */
  ghostEquipments?: number;
}

function Figure({ label, value, hint, alert }: { label: string; value: number; hint: string; alert?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5 rounded-lg border bg-surface p-3", alert ? "border-warning/50" : "border-border")}>
      <span className="text-caption text-text-muted">{label}</span>
      <span className="text-h2 tabular-nums text-text">{formatNumber(value)}</span>
      <span className="text-caption text-text-muted">{hint}</span>
      {alert && <Badge tone="warning">À vérifier</Badge>}
    </div>
  );
}

/**
 * Accueil mobile réduit : l'action du terrain d'abord (scanner), puis seulement les chiffres qui décident de la journée.
 * Le tableau de bord complet reste sur grand écran.
 */
export function MobileHomeSummary({ data, scanHref, onScan }: { data: MobileHomeData; scanHref: string; onScan: () => void }) {
  return (
    <section aria-label="Accueil" className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-h2 text-text">Bonjour {data.firstName}</h1>
        <p className="mt-0.5 text-body text-text-muted">Voici l'essentiel du parc aujourd'hui.</p>
      </header>
      <a
        href={scanHref}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          onScan();
        }}
        className={cn(buttonClasses("primary", "lg"), "w-full gap-3 py-4 text-body-lg")}
      >
        <ScanLine className="size-6" aria-hidden="true" />
        Scanner un équipement
      </a>
      <div className="grid grid-cols-2 gap-3">
        <Figure label="Équipements" value={data.equipments} hint="dans le parc" />
        <Figure label="Affectations" value={data.activeAssignments} hint="en cours" />
        <Figure label="Inventaires" value={data.campaignsInProgress} hint={data.campaignsInProgress > 1 ? "campagnes en cours" : "campagne en cours"} />
        {data.ghostEquipments !== undefined && <Figure label="À surveiller" value={data.ghostEquipments} hint="introuvables ou non vérifiés" alert={data.ghostEquipments > 0} />}
      </div>
    </section>
  );
}
