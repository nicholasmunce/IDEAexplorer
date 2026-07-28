import { schoolYear } from "@/lib/format";

export interface TrendPoint {
  year: number;
  value: number | null;
}

export interface TrendSeries {
  label: string;
  points: TrendPoint[];
  /** Index into the --series-N palette. 1 is the primary jurisdiction. */
  tone?: number;
}

/**
 * Multi-year line chart, pure SVG — no chart library, and none warranted for a
 * handful of points.
 *
 * Lines are labelled at their right-hand end rather than in a detached legend,
 * so reading which line is which needs no back-and-forth, and colour is never
 * the only carrier of that information. Gaps (a year a jurisdiction has no value
 * for) break the line instead of interpolating across them — a missing year is
 * not a straight line between its neighbours.
 */
export function TrendChart({
  series,
  format,
  caption,
  height = 96,
  showArea,
}: {
  series: TrendSeries[];
  format: (v: number) => string;
  caption?: string;
  height?: number;
  /** Area fill under the line. Only sensible for a single series. */
  showArea?: boolean;
}) {
  const drawn = series.filter((s) => s.points.filter((p) => p.value != null).length >= 2);
  if (!drawn.length) return null;

  const single = drawn.length === 1;
  const W = 360;
  const H = height;
  const padX = 8;
  const padTop = 14;
  const padBottom = 22;
  // Room for the end labels once there is more than one line to tell apart.
  const padRight = single ? padX : 78;

  const allPoints = drawn.flatMap((s) => s.points.filter((p): p is { year: number; value: number } => p.value != null));
  const years = allPoints.map((p) => p.year);
  const values = allPoints.map((p) => p.value);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const minY = Math.min(...values);
  const maxY = Math.max(...values);
  const spanX = maxYear - minYear || 1;
  const spanY = maxY - minY || 1;

  const x = (yr: number) => padX + ((yr - minYear) / spanX) * (W - padX - padRight);
  const y = (v: number) => padTop + (1 - (v - minY) / spanY) * (H - padTop - padBottom);

  /** Break the path wherever a year has no value, rather than spanning the gap. */
  const pathOf = (points: TrendPoint[]) => {
    let d = "";
    let penDown = false;
    for (const p of points) {
      if (p.value == null) {
        penDown = false;
        continue;
      }
      d += `${penDown ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.value).toFixed(1)} `;
      penDown = true;
    }
    return d.trim();
  };

  /**
   * End-label positions, nudged apart where they'd overlap.
   *
   * Two jurisdictions with near-identical values are the interesting case, not
   * an edge case — and that's exactly when their labels land on top of each
   * other and neither is readable. Push them to a minimum spacing, then shift
   * the whole stack up if it runs off the bottom.
   */
  const LABEL_GAP = 11;
  const endLabels = drawn.map((s, i) => {
    const pts = s.points.filter((p): p is { year: number; value: number } => p.value != null);
    const last = pts[pts.length - 1]!;
    return { label: s.label, tone: s.tone ?? i + 1, y: y(last.value) + 3.5, ideal: y(last.value) + 3.5 };
  });
  const stacked = [...endLabels].sort((a, b) => a.ideal - b.ideal);
  let prevY = -Infinity;
  for (const l of stacked) {
    l.y = Math.max(l.ideal, prevY + LABEL_GAP);
    prevY = l.y;
  }
  const overflow = stacked.length ? stacked[stacked.length - 1]!.y - (H - 4) : 0;
  if (overflow > 0) for (const l of stacked) l.y -= overflow;
  const labelY = new Map(endLabels.map((l) => [l.label, l.y]));

  const summary = drawn
    .map((s) => {
      const pts = s.points.filter((p): p is { year: number; value: number } => p.value != null);
      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      return `${s.label}: ${format(first.value)} in ${schoolYear(first.year)} to ${format(last.value)} in ${schoolYear(last.year)}`;
    })
    .join(". ");

  return (
    <figure className="trend" style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        preserveAspectRatio="xMidYMid meet"
        className={single ? "trend-single" : "trend-multi"}
      >
        {drawn.map((s, i) => {
          const tone = s.tone ?? i + 1;
          const color = single ? "currentColor" : `var(--series-${tone})`;
          const pts = s.points.filter((p): p is { year: number; value: number } => p.value != null);
          const last = pts[pts.length - 1]!;
          const path = pathOf(s.points);
          return (
            <g key={s.label} className="trend-series">
              {showArea && single ? (
                <path
                  d={`${path} L${x(last.year).toFixed(1)},${(H - padBottom).toFixed(1)} L${x(pts[0]!.year).toFixed(1)},${(H - padBottom).toFixed(1)} Z`}
                  fill={color}
                  opacity={0.1}
                />
              ) : null}
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {pts.map((p) => (
                <circle
                  key={p.year}
                  cx={x(p.year)}
                  cy={y(p.value)}
                  r={p.year === last.year ? 3.5 : 2}
                  fill={color}
                />
              ))}
              {single ? (
                <text
                  x={x(last.year)}
                  y={y(last.value) - 7}
                  fontSize="11.5"
                  fontWeight={600}
                  fill={color}
                  textAnchor="end"
                >
                  {format(last.value)}
                </text>
              ) : (
                <>
                  {/* Leader line, for when the label had to be nudged off its point. */}
                  {Math.abs((labelY.get(s.label) ?? 0) - (y(last.value) + 3.5)) > 1 ? (
                    <line
                      x1={x(last.year) + 2}
                      y1={y(last.value)}
                      x2={x(last.year) + 5}
                      y2={(labelY.get(s.label) ?? 0) - 3.5}
                      stroke={color}
                      strokeWidth={1}
                      opacity={0.5}
                    />
                  ) : null}
                  <text x={x(last.year) + 6} y={labelY.get(s.label)} fontSize="10.5" fontWeight={600} fill={color}>
                    {s.label}
                  </text>
                </>
              )}
            </g>
          );
        })}

        <text x={x(minYear)} y={H - 7} fontSize="11" fill="var(--muted)" textAnchor="start">
          {schoolYear(minYear)}
        </text>
        <text x={x(maxYear)} y={H - 7} fontSize="11" fill="var(--muted)" textAnchor="end">
          {schoolYear(maxYear)}
        </text>
      </svg>
      {caption ? <figcaption className="cap">{caption}</figcaption> : null}
    </figure>
  );
}
