/** Classes de série (couleur de remplissage / de trait) alimentées par les jetons --color-chart-N. */
export const SERIES = [
  { fill: "bg-chart-1", stroke: "stroke-chart-1", svgFill: "fill-chart-1" },
  { fill: "bg-chart-2", stroke: "stroke-chart-2", svgFill: "fill-chart-2" },
  { fill: "bg-chart-3", stroke: "stroke-chart-3", svgFill: "fill-chart-3" },
  { fill: "bg-chart-4", stroke: "stroke-chart-4", svgFill: "fill-chart-4" },
  { fill: "bg-chart-5", stroke: "stroke-chart-5", svgFill: "fill-chart-5" },
] as const;

export const seriesAt = (index: number) => SERIES[index % SERIES.length];
