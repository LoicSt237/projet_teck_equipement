import { seriesAt } from "./palette";

export interface DonutDatum {
  label: string;
  value: number;
}

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Anneau de répartition avec légende textuelle (libellé, valeur, pourcentage) : jamais la couleur seule. */
export function DonutChart({ data, centerLabel }: { data: DonutDatum[]; centerLabel: string }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  let offset = 0;
  const description = data.map((d) => `${d.label} : ${d.value}`).join(", ");

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative size-40 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={`Répartition — ${description}`}>
          <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="12" className="stroke-surface-sunken" />
          {total > 0 &&
            data.map((d, i) => {
              const length = (d.value / total) * CIRCUMFERENCE;
              const segment = (
                <circle
                  key={d.label}
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  strokeWidth="12"
                  strokeDasharray={`${Math.max(length - 1, 0)} ${CIRCUMFERENCE}`}
                  strokeDashoffset={-offset}
                  className={seriesAt(i).stroke}
                />
              );
              offset += length;
              return segment;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-h2 tabular-nums text-text">{total.toLocaleString("fr-FR")}</span>
          <span className="text-caption text-text-muted">{centerLabel}</span>
        </div>
      </div>
      <ul className="flex w-full flex-col gap-2">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center justify-between gap-3 text-body">
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className={`size-3 shrink-0 rounded-sm ${seriesAt(i).fill}`} />
              <span className="truncate text-text">{d.label}</span>
            </span>
            <span className="tabular-nums text-text-muted">
              {d.value.toLocaleString("fr-FR")}
              {total > 0 && ` · ${Math.round((d.value / total) * 100)} %`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
