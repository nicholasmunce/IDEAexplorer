import { schoolYear } from "@/lib/format";

export interface TrendPoint {
  year: number;
  value: number | null;
}

/**
 * Compact multi-year line + area sparkline. Pure SVG (no chart lib), themed via
 * the current color. Returns null when there's nothing to plot.
 */
export function TrendChart({
  points,
  format,
  caption,
}: {
  points: TrendPoint[];
  format: (v: number) => string;
  caption?: string;
}) {
  const pts = points.filter((p): p is { year: number; value: number } => p.value != null);
  if (pts.length < 2) return null;

  const W = 360;
  const H = 96;
  const padX = 8;
  const padTop = 14;
  const padBottom = 22;
  const years = pts.map((p) => p.year);
  const values = pts.map((p) => p.value);
  const minY = Math.min(...values);
  const maxY = Math.max(...values);
  const spanX = years[years.length - 1] - years[0] || 1;
  const spanY = maxY - minY || 1;

  const x = (yr: number) => padX + ((yr - years[0]) / spanX) * (W - 2 * padX);
  const y = (v: number) => padTop + (1 - (v - minY) / spanY) * (H - padTop - padBottom);

  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(years[years.length - 1]).toFixed(1)},${(H - padBottom).toFixed(1)} L${x(years[0]).toFixed(1)},${(H - padBottom).toFixed(1)} Z`;
  const last = pts[pts.length - 1];
  const first = pts[0];

  const summary = `Trend from ${schoolYear(first.year)} (${format(first.value)}) to ${schoolYear(last.year)} (${format(last.value)}).`;

  return (
    <figure className="trend" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} preserveAspectRatio="xMidYMid meet">
        <path d={area} fill="currentColor" opacity={0.1} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p) => (
          <circle key={p.year} cx={x(p.year)} cy={y(p.value)} r={p.year === last.year ? 3.5 : 2} fill="currentColor" />
        ))}
        <text x={x(first.year)} y={H - 7} fontSize="11" fill="var(--muted)" textAnchor="start">
          {schoolYear(first.year)}
        </text>
        <text x={x(last.year)} y={H - 7} fontSize="11" fill="var(--muted)" textAnchor="end">
          {schoolYear(last.year)}
        </text>
        <text x={x(last.year)} y={y(last.value) - 7} fontSize="11.5" fontWeight={600} fill="currentColor" textAnchor="end">
          {format(last.value)}
        </text>
      </svg>
      {caption ? <figcaption className="cap">{caption}</figcaption> : null}
    </figure>
  );
}
