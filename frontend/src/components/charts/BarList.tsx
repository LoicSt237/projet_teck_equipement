import { seriesAt } from "./palette";

export interface BarDatum {
  label: string;
  value: number;
}

/**
 * Barres horizontales classées. Chaque barre porte son libellé ET sa valeur en texte : le graphique reste
 * compréhensible sans percevoir les couleurs.
 */
export function BarList({ data, unit = "" }: { data: BarDatum[]; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="flex flex-col gap-3">
      {data.map((d, i) => (
        <li key={d.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-caption">
            <span className="min-w-0 truncate text-text">{d.label}</span>
            <span className="tabular-nums text-text-muted">
              {d.value.toLocaleString("fr-FR")}
              {unit}
            </span>
          </div>
          <div
            role="meter"
            aria-label={d.label}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={d.value}
            className="h-2 overflow-hidden rounded-full bg-surface-sunken"
          >
            <div
              className={`h-full origin-left animate-scale-in rounded-full ${seriesAt(i).fill}`}
              style={{ width: `${(d.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
