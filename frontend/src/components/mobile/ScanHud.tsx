import { Progress } from "../ui/Progress";

export interface ScanHudProps {
  title: string;
  verified: number;
  total: number;
  /** Trouvés dans une autre localisation (facultatif, affiché seulement s'il y en a). */
  moved?: number;
}

/** Bandeau d'avancement du mode inventaire : nom de la campagne et « vérifiés / attendus », toujours visibles pendant le scan. */
export function ScanHud({ title, verified, total, moved = 0 }: ScanHudProps) {
  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-border bg-surface px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-body font-medium text-text">{title}</p>
        <p className="shrink-0 text-h3 tabular-nums text-text">
          {verified} / {total}
        </p>
      </div>
      <Progress className="mt-2" value={verified} max={total} label={`Avancement de « ${title} »`} tone={total > 0 && verified === total ? "success" : "primary"} />
      <p className="mt-1.5 text-caption tabular-nums text-text-muted">
        {total - verified === 0 ? "Tous les équipements sont vérifiés." : `${total - verified} restant${total - verified > 1 ? "s" : ""} à vérifier`}
        {moved > 0 && ` · ${moved} trouvé${moved > 1 ? "s" : ""} ailleurs`}
      </p>
    </div>
  );
}
