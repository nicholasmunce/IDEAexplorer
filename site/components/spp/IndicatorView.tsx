"use client";

import { useMemo, useState } from "react";

import { ComparabilityNote } from "./ComparabilityNote";
import { sppStateHref } from "@/lib/href";
import { SPP_SOURCE, SPP_SOURCE_URL } from "@/lib/spp-constants";
import { ffyLabel, ffyLong, metLabel, sppDelta, sppPct } from "@/lib/spp-format";
import type { BenchmarkPoint, EntityRef, IndicatorFile, LeanPoint } from "@/lib/spp-types";

interface Props {
  file: IndicatorFile;
  entities: EntityRef[];
}

type Scope = "states" | "all";
type RankSort = "value" | "name" | "gap";
type GridMode = "value" | "met";
type GridSort = "latest" | "name" | "change";

/** Sequential blue, light→dark: low value → high value. */
const RAMP = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95"];

export function IndicatorView({ file, entities }: Props) {
  const meta = file.indicator;
  const nameOf = useMemo(() => new Map(entities.map((e) => [e.code, e.name])), [entities]);
  const isState = useMemo(() => new Map(entities.map((e) => [e.code, e.isState])), [entities]);

  const [group, setGroup] = useState(meta.primaryGroup);
  const [ffy, setFfy] = useState(() => meta.ffys[meta.ffys.length - 1] ?? 2023);
  const [scope, setScope] = useState<Scope>("states");
  const [rankSort, setRankSort] = useState<RankSort>("value");
  const [highlight, setHighlight] = useState<string>("");
  const [gridMode, setGridMode] = useState<GridMode>("value");
  const [gridSort, setGridSort] = useState<GridSort>("latest");

  const groupRows = useMemo(
    () => file.rows.filter((r) => r.group === group && (scope === "all" || isState.get(r.code))),
    [file.rows, group, scope, isState],
  );

  const activeGroup = meta.groups.find((g) => g.key === group) ?? meta.groups[0];
  const direction = activeGroup?.direction ?? meta.direction;

  // ---- View 3: across states, one year ----------------------------------
  const ranked = useMemo(() => {
    const rows = groupRows
      .map((r) => ({ code: r.code, point: r.points.find((p) => p.ffy === ffy) }))
      .filter((r): r is { code: string; point: LeanPoint } => !!r.point && r.point.actual != null);

    const cmp: Record<RankSort, (a: typeof rows[0], b: typeof rows[0]) => number> = {
      // "Best first" depends on which way is good for this measure.
      value: (a, b) => (direction === "higher" ? b.point.actual! - a.point.actual! : a.point.actual! - b.point.actual!),
      name: (a, b) => (nameOf.get(a.code) ?? a.code).localeCompare(nameOf.get(b.code) ?? b.code),
      gap: (a, b) => gapToTarget(a.point, direction) - gapToTarget(b.point, direction),
    };
    return [...rows].sort(cmp[rankSort]);
  }, [groupRows, ffy, rankSort, direction, nameOf]);

  const benchmark: BenchmarkPoint | undefined = file.benchmarks.find((b) => b.group === group && b.ffy === ffy);
  const rankMax = Math.max(...ranked.map((r) => r.point.actual ?? 0), 1);

  // ---- View 4: across states, across years -------------------------------
  const gridFfys = meta.ffys;
  const gridRows = useMemo(() => {
    const withValues = groupRows.map((r) => {
      const byFfy = new Map(r.points.map((p) => [p.ffy, p]));
      const seen = gridFfys.map((y) => byFfy.get(y) ?? null).filter((p): p is LeanPoint => !!p && p.actual != null);
      const firstPoint = seen[0];
      const lastPoint = seen[seen.length - 1];
      return {
        code: r.code,
        byFfy,
        latest: lastPoint?.actual ?? null,
        change: firstPoint && lastPoint && seen.length > 1 ? lastPoint.actual! - firstPoint.actual! : null,
      };
    });

    const cmp: Record<GridSort, (a: typeof withValues[0], b: typeof withValues[0]) => number> = {
      latest: (a, b) =>
        nullsLast(a.latest, b.latest, (x, y) => (direction === "higher" ? y - x : x - y)),
      name: (a, b) => (nameOf.get(a.code) ?? a.code).localeCompare(nameOf.get(b.code) ?? b.code),
      change: (a, b) => nullsLast(a.change, b.change, (x, y) => (direction === "higher" ? y - x : x - y)),
    };
    return [...withValues].sort(cmp[gridSort]);
  }, [groupRows, gridFfys, gridSort, direction, nameOf]);

  // Span the ramp over the values actually present. Anchoring at zero when no
  // jurisdiction is anywhere near zero would squeeze every cell into two
  // indistinguishable steps.
  const scale = useMemo(() => {
    const vals = gridRows.flatMap((r) => [...r.byFfy.values()].map((p) => p.actual).filter((v): v is number => v != null));
    if (!vals.length) return { lo: 0, hi: 1 };
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return { lo, hi: hi > lo ? hi : lo + 1 };
  }, [gridRows]);

  const notComparable = meta.comparability === "state-defined";

  return (
    <>
      <ComparabilityNote meta={meta} />

      {/* ---- View 3 ---- */}
      <section className="card" id="ranking" aria-labelledby="ranking-h">
        <div className="spp-card-head">
          <div>
            <h3 id="ranking-h">Every jurisdiction, one year</h3>
            <p className="caption">
              {notComparable
                ? "These values are ordered so you can find a jurisdiction quickly — but because each one sets its own definition, the order is not a ranking of performance."
                : "Reported values side by side, with the median across the 50 states and DC for reference."}
            </p>
          </div>
          <div className="spp-controls">
            <label className="spp-control">
              <span>Year</span>
              <select value={ffy} onChange={(e) => setFfy(Number(e.target.value))}>
                {[...meta.ffys].reverse().map((y) => (
                  <option key={y} value={y}>
                    {ffyLong(y)}
                  </option>
                ))}
              </select>
            </label>
            {meta.groups.length > 1 ? (
              <label className="spp-control">
                <span>Sub-measure</span>
                <select value={group} onChange={(e) => setGroup(e.target.value)}>
                  {meta.groups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="spp-control">
              <span>Include</span>
              <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
                <option value="states">50 states + DC</option>
                <option value="all">All 60 reporting entities</option>
              </select>
            </label>
            <label className="spp-control">
              <span>Order</span>
              <select value={rankSort} onChange={(e) => setRankSort(e.target.value as RankSort)}>
                <option value="value">By value</option>
                <option value="name">A–Z</option>
                <option value="gap">By distance from target</option>
              </select>
            </label>
            <label className="spp-control">
              <span>Highlight</span>
              <select value={highlight} onChange={(e) => setHighlight(e.target.value)}>
                <option value="">None</option>
                {entities.map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {benchmark ? (
          <div className="stat-grid" style={{ marginBottom: 16 }}>
            <div className="stat">
              <div className="num">{sppPct(benchmark.median)}</div>
              <div className="lbl">Median, 50 states + DC</div>
            </div>
            <div className="stat">
              <div className="num">
                {benchmark.met}
                <span className="of">/{benchmark.reporting}</span>
              </div>
              <div className="lbl">Met their own target</div>
            </div>
          </div>
        ) : null}

        {ranked.length ? (
          <ul className="spp-rank" role="list">
            {ranked.map(({ code, point }) => {
              const pct = ((point.actual ?? 0) / rankMax) * 100;
              const medianPct = benchmark?.median != null ? (benchmark.median / rankMax) * 100 : null;
              return (
                <li key={code} className={`spp-rank-row${highlight === code ? " is-highlight" : ""}`}>
                  <a className="spp-rank-name" href={sppStateHref(code)}>
                    {nameOf.get(code) ?? code}
                  </a>
                  <span className="spp-rank-track">
                    <span className="spp-rank-fill" style={{ width: `${Math.max(pct, 0.6)}%` }} />
                    {medianPct != null ? (
                      <span className="spp-rank-median" style={{ left: `${medianPct}%` }} aria-hidden="true" />
                    ) : null}
                  </span>
                  <span className="spp-rank-value">{sppPct(point.actual)}</span>
                  <span className={`spp-mark ${point.met === true ? "met" : point.met === false ? "missed" : "unknown"}`}>
                    <span aria-hidden="true">{point.met === true ? "●" : point.met === false ? "◆" : "○"}</span>
                    <span className="sr-only">{metLabel(point.met, point.metSource)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="spp-empty">No jurisdiction reported a value for {ffyLabel(ffy)}.</p>
        )}

        <p className="spp-legend static">
          <span className="key median">Median (50 states + DC)</span>
          <span className="key met">● Met target</span>
          <span className="key missed">◆ Missed</span>
          <span className="key unknown">○ No verdict</span>
        </p>
        <p className="source-note">
          Bars are drawn against the largest reported value, not to 100%.{" "}
          <a href={SPP_SOURCE_URL}>{SPP_SOURCE}</a>, {ffyLong(ffy)}.
        </p>
      </section>

      {/* ---- View 4 ---- */}
      <section className="card" id="grid" aria-labelledby="grid-h">
        <div className="spp-card-head">
          <div>
            <h3 id="grid-h">Every jurisdiction, every year</h3>
            <p className="caption">
              The whole cube for this indicator: each row is a jurisdiction, each column a reporting year.
            </p>
          </div>
          <div className="spp-controls">
            <label className="spp-control">
              <span>Show</span>
              <select value={gridMode} onChange={(e) => setGridMode(e.target.value as GridMode)}>
                <option value="value">Reported value</option>
                <option value="met">Target met</option>
              </select>
            </label>
            <label className="spp-control">
              <span>Order</span>
              <select value={gridSort} onChange={(e) => setGridSort(e.target.value as GridSort)}>
                <option value="latest">By latest value</option>
                <option value="change">By change over the period</option>
                <option value="name">A–Z</option>
              </select>
            </label>
          </div>
        </div>

        <div className="spp-table-wrap">
          <table className="spp-grid">
            <caption className="sr-only">
              Indicator {meta.id} ({meta.short}) by jurisdiction and federal fiscal year
            </caption>
            <thead>
              <tr>
                <th scope="col" className="spp-grid-name">
                  Jurisdiction
                </th>
                {gridFfys.map((y) => (
                  <th scope="col" key={y}>
                    {String(y).slice(2)}
                  </th>
                ))}
                <th scope="col" className="num-col">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {gridRows.map((r) => (
                <tr key={r.code} className={highlight === r.code ? "is-highlight" : undefined}>
                  <th scope="row" className="spp-grid-name">
                    <a href={sppStateHref(r.code)}>{nameOf.get(r.code) ?? r.code}</a>
                  </th>
                  {gridFfys.map((y) => {
                    const p = r.byFfy.get(y);
                    return (
                      <td key={y} className="spp-cell-wrap">
                        <GridCell point={p ?? null} mode={gridMode} scale={scale} ffy={y} />
                      </td>
                    );
                  })}
                  <td className="num-col">
                    {r.change == null ? (
                      "—"
                    ) : (
                      <span className={improvedFor(r.change, direction)}>{sppDelta(r.change)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {gridMode === "value" ? (
          <p className="spp-legend static">
            <span className="key">Lighter = lower value</span>
            <span className="spp-ramp" aria-hidden="true">
              {RAMP.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </span>
            <span className="key">Darker = higher value</span>
            <span className="key-note">
              {direction === "higher" ? "Higher is better here." : "Lower is better here."}
            </span>
          </p>
        ) : (
          <p className="spp-legend static">
            <span className="key met">● Met target</span>
            <span className="key missed">◆ Missed target</span>
            <span className="key unknown">○ No verdict</span>
          </p>
        )}
        <p className="source-note">
          Columns are federal fiscal years (&ldquo;{String(gridFfys[gridFfys.length - 1]).slice(2)}&rdquo; is{" "}
          {ffyLong(gridFfys[gridFfys.length - 1]!)}). Change compares each jurisdiction&apos;s first and last reported
          years, which are not the same for every jurisdiction.
        </p>
      </section>
    </>
  );
}

/**
 * One cell of the cube. In "met" mode the verdict carries a glyph as well as a
 * colour, because met/missed is a green/red pair that colourblind readers
 * cannot separate on hue alone.
 */
function GridCell({
  point,
  mode,
  scale,
  ffy,
}: {
  point: LeanPoint | null;
  mode: GridMode;
  scale: { lo: number; hi: number };
  ffy: number;
}) {
  if (!point || point.actual == null) {
    return <span className="spp-cell empty" title={`${ffyLabel(ffy)}: not reported`} />;
  }
  const label = `${ffyLabel(ffy)}: ${sppPct(point.actual)} (target ${sppPct(point.target)}) — ${metLabel(point.met, point.metSource)}`;

  if (mode === "met") {
    const cls = point.met === true ? "met" : point.met === false ? "missed" : "unknown";
    return (
      <span className={`spp-cell status ${cls}`} title={label}>
        <span aria-hidden="true">{point.met === true ? "●" : point.met === false ? "◆" : "○"}</span>
        <span className="sr-only">{label}</span>
      </span>
    );
  }

  const t = (point.actual - scale.lo) / (scale.hi - scale.lo || 1);
  const idx = Math.min(RAMP.length - 1, Math.max(0, Math.round(t * (RAMP.length - 1))));
  return (
    <span className="spp-cell value" style={{ background: RAMP[idx] }} title={label}>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Distance from target in the direction that counts as falling short. */
function gapToTarget(p: LeanPoint, direction: "higher" | "lower"): number {
  if (p.actual == null || p.target == null) return Number.POSITIVE_INFINITY;
  return direction === "higher" ? p.target - p.actual : p.actual - p.target;
}

const improvedFor = (delta: number, direction: "higher" | "lower") =>
  delta === 0 ? "" : (direction === "higher") === delta > 0 ? "up" : "down";

/** Sort comparator that always pushes missing values to the bottom. */
function nullsLast(a: number | null, b: number | null, cmp: (x: number, y: number) => number): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return cmp(a, b);
}
