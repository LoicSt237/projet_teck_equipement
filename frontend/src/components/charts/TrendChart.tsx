import { seriesAt } from "./palette";

export interface TrendPoint {
  label: string;
  value: number;
}

const W = 600;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 28, left: 36 };

/** Courbe d'évolution avec zone, grille légère et tableau de données masqué pour les lecteurs d'écran. */
export function TrendChart({ data, title }: { data: TrendPoint[]; title: string }) {
  if (data.length === 0) return null;
  const max = Math.max(1, ...data.map((d) => d.value));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(data.length - 1).toFixed(1)},${PAD.top + innerH} L${x(0).toFixed(1)},${PAD.top + innerH} Z`;
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t));
  const s = seriesAt(0);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth="1" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-text-muted" fontSize="11">
              {t}
            </text>
          </g>
        ))}
        <path d={area} className={`${s.svgFill} opacity-15`} />
        <path d={line} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={s.stroke} />
        {data.map((d, i) => (
          <g key={d.label}>
            <circle cx={x(i)} cy={y(d.value)} r="3.5" className={`${s.svgFill} stroke-surface`} strokeWidth="2" />
            {(data.length <= 8 || i % 2 === 0) && (
              <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-text-muted" fontSize="11">
                {d.label}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Période</th>
              <th scope="col">Valeur</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <td>{d.label}</td>
                <td>{d.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
