import { seriesAt } from "./palette";

export interface BarDatum {
  label: string;
  value: number;
  /** Précision sous le libellé (par exemple « 40 disponibles »). */
  note?: string;
}

/**
 * Barres horizontales classées. Chaque barre porte son libellé ET sa valeur en texte : le graphique reste
 * compréhensible sans percevoir les couleurs.
 */
export function BarList({ data, unit = "", formatValue }: { data: BarDatum[]; unit?: string; formatValue?: (value: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="flex flex-col gap-3">
      {data.map((d, i) => (
        <li key={d.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-caption">
            <span className="min-w-0 break-words text-text">{d.label}</span>
            <span className="tabular-nums text-text-muted">
              {formatValue ? formatValue(d.value) : `${d.value.toLocaleString("fr-FR")}${unit}`}
            </span>
          </div>
          {d.note && <p className="mb-1 text-caption text-text-muted">{d.note}</p>}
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
