import { CYCLE_BREAK_FFY } from "@/lib/spp-constants";
import { ffyLabel, metLabel, sppPct } from "@/lib/spp-format";
import type { Direction, MetSource } from "@/lib/spp-types";

/** The minimum a point needs to be plotted — satisfied by both Point and LeanPoint. */
export interface TrendPoint {
  ffy: number;
  actual: number | null;
  target: number | null;
  met: boolean | null;
  metSource: MetSource;
}

const W = 640;
const H = 230;
const PAD = { top: 16, right: 14, bottom: 34, left: 42 };

/**
 * A state's reported value against the target it set, year by year — the shape
 * the SPP/APR is actually built around. Dots are coloured by whether the state
 * met that year's target, and the FFY 2020 rebaselining is drawn as a break
 * rather than smoothed over, because targets on either side are not the same
 * promise.
 */
export function TargetTrend({
  points,
  direction,
  label,
  compact = false,
}: {
  points: TrendPoint[];
  direction: Direction;
  label: string;
  compact?: boolean;
}) {
  const plotted = points.filter((p) => p.actual != null || p.target != null);
  if (plotted.length < 2) {
    return <p className="spp-empty">Not enough reported years to draw a trend.</p>;
  }

  const ffys = plotted.map((p) => p.ffy);
  const minFfy = Math.min(...ffys);
  const maxFfy = Math.max(...ffys);
  const spanX = maxFfy - minFfy || 1;

  const values = plotted.flatMap((p) => [p.actual, p.target].filter((v): v is number => v != null));
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // Give the line room to breathe without pretending the axis starts at zero.
  const padY = Math.max((hi - lo) * 0.15, 2);
  const minY = Math.max(0, lo - padY);
  const maxY = Math.min(100, hi + padY);
  const spanY = maxY - minY || 1;

  const height = compact ? 170 : H;
  const innerH = height - PAD.top - PAD.bottom;
  const x = (ffy: number) => PAD.left + ((ffy - minFfy) / spanX) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - minY) / spanY) * innerH;

  const path = (pick: (p: TrendPoint) => number | null) => {
    // Break the line wherever a year is missing so gaps read as gaps.
    let d = "";
    let pen = false;
    for (const p of plotted) {
      const v = pick(p);
      if (v == null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(p.ffy).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const withActual = plotted.filter((p) => p.actual != null);
  const first = withActual[0];
  const last = withActual[withActual.length - 1];
  const met = withActual.filter((p) => p.met === true).length;
  const judged = withActual.filter((p) => p.met != null).length;

  const summary =
    `${label}: ${first && last ? `${sppPct(first.actual)} in ${ffyLabel(first.ffy)} to ${sppPct(last.actual)} in ${ffyLabel(last.ffy)}` : "no reported values"}. ` +
    `${directionNote(direction)} Target met in ${met} of ${judged} years with a verdict.`;

  const showBreak = minFfy < CYCLE_BREAK_FFY && maxFfy >= CYCLE_BREAK_FFY;
  const ticks = axisTicks(minY, maxY);

  return (
    <figure className="spp-trend" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={summary} preserveAspectRatio="xMidYMid meet">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="spp-gridline" />
            <text x={PAD.left - 7} y={y(t) + 4} className="spp-axis" textAnchor="end">
              {t}%
            </text>
          </g>
        ))}

        {showBreak ? (
          <g>
            <line
              x1={x(CYCLE_BREAK_FFY - 0.5)}
              x2={x(CYCLE_BREAK_FFY - 0.5)}
              y1={PAD.top}
              y2={height - PAD.bottom}
              className="spp-break"
            />
            <text x={x(CYCLE_BREAK_FFY - 0.5) + 5} y={PAD.top + 10} className="spp-axis">
              new baseline
            </text>
          </g>
        ) : null}

        <path d={path((p) => p.target)} className="spp-line-target" fill="none" />
        <path d={path((p) => p.actual)} className="spp-line-actual" fill="none" />

        {plotted.map((p) =>
          p.actual == null ? null : (
            <StatusMark
              key={p.ffy}
              cx={x(p.ffy)}
              cy={y(p.actual)}
              met={p.met}
              emphasis={p.ffy === last?.ffy}
              title={`${ffyLabel(p.ffy)}: ${sppPct(p.actual)} (target ${sppPct(p.target)}) — ${metLabel(p.met, p.metSource)}`}
            />
          ),
        )}

        {plotted.map((p, i) =>
          i % Math.ceil(plotted.length / 8) === 0 || p.ffy === maxFfy ? (
            <text key={p.ffy} x={x(p.ffy)} y={height - 12} className="spp-axis" textAnchor="middle">
              {p.ffy}
            </text>
          ) : null,
        )}
      </svg>

      <figcaption className="spp-legend">
        <span className="key actual">Reported</span>
        <span className="key target">Target</span>
        <span className="key met">
          <LegendMark met={true} /> Met
        </span>
        <span className="key missed">
          <LegendMark met={false} /> Missed
        </span>
        <span className="key unknown">
          <LegendMark met={null} /> No verdict
        </span>
        <span className="key-note">{directionNote(direction)}</span>
      </figcaption>
    </figure>
  );
}

const directionNote = (d: Direction) => (d === "higher" ? "Higher is better." : "Lower is better.");

/**
 * Met and missed also differ in shape, not just colour. Green-vs-red is the
 * one pair red-green colourblind readers cannot separate, so the verdict must
 * survive with the colour removed: filled circle = met, diamond = missed,
 * hollow ring = no verdict.
 */
function StatusMark({
  cx,
  cy,
  met,
  emphasis,
  title,
}: {
  cx: number;
  cy: number;
  met: boolean | null;
  emphasis?: boolean;
  title: string;
}) {
  const r = emphasis ? 5.5 : 4.5;
  const cls = `spp-dot ${met === true ? "met" : met === false ? "missed" : "unknown"}`;
  const node =
    met === false ? (
      <rect
        x={cx - r}
        y={cy - r}
        width={r * 2}
        height={r * 2}
        className={cls}
        transform={`rotate(45 ${cx} ${cy})`}
      />
    ) : (
      <circle cx={cx} cy={cy} r={r} className={cls} />
    );
  return (
    <g>
      {node}
      <title>{title}</title>
    </g>
  );
}

/** The same marks at legend scale, so the key teaches the shapes. */
function LegendMark({ met }: { met: boolean | null }) {
  const cls = `spp-dot ${met === true ? "met" : met === false ? "missed" : "unknown"}`;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="spp-legend-mark">
      {met === false ? (
        <rect x={2} y={2} width={8} height={8} className={cls} transform="rotate(45 6 6)" />
      ) : (
        <circle cx={6} cy={6} r={4.5} className={cls} />
      )}
    </svg>
  );
}

/** Four or five round gridline values across the visible range. */
function axisTicks(minY: number, maxY: number): number[] {
  const span = maxY - minY;
  const step = span > 60 ? 25 : span > 30 ? 10 : span > 12 ? 5 : span > 5 ? 2 : 1;
  const out: number[] = [];
  for (let t = Math.ceil(minY / step) * step; t <= maxY; t += step) out.push(Math.round(t * 10) / 10);
  return out;
}
