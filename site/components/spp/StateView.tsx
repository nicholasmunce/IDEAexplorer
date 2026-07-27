"use client";

import { useMemo, useState } from "react";

import { TargetTrend } from "./TargetTrend";
import { DeterminationChip } from "./DeterminationChip";
import { ComparabilityNote } from "./ComparabilityNote";
import { sppIndicatorHref } from "@/lib/href";
import { SPP_SOURCE, SPP_SOURCE_URL } from "@/lib/spp-constants";
import {
  ffyLabel,
  ffyLong,
  improved,
  metLabel,
  metSourceNote,
  sppDelta,
  sppPct,
} from "@/lib/spp-format";
import type { GroupMeta, IndicatorMeta, Point, Series, StateFile } from "@/lib/spp-types";

interface Props {
  state: StateFile;
  indicators: IndicatorMeta[];
}

const seriesKey = (indicator: string, group: string) => `${indicator}|${group}`;

export function StateView({ state, indicators }: Props) {
  const byKey = useMemo(() => {
    const m = new Map<string, Series>();
    for (const s of state.series) m.set(seriesKey(s.indicator, s.group), s);
    return m;
  }, [state.series]);

  const metaById = useMemo(() => new Map(indicators.map((i) => [i.id, i])), [indicators]);

  /** Years this state actually reported, newest first. */
  const ffys = useMemo(() => {
    const set = new Set<number>();
    for (const s of state.series) for (const p of s.points) set.add(p.ffy);
    return [...set].sort((a, b) => b - a);
  }, [state.series]);

  const [ffy, setFfy] = useState(() => Math.max(...state.reportFfys));
  const [indicatorId, setIndicatorId] = useState(() => indicators[0]?.id ?? "1");
  const meta = metaById.get(indicatorId) ?? indicators[0];
  const [group, setGroup] = useState<string | null>(null);

  const activeGroup: GroupMeta | undefined =
    meta?.groups.find((g) => g.key === group) ?? meta?.groups.find((g) => g.key === meta.primaryGroup) ?? meta?.groups[0];

  const trendSeries = meta && activeGroup ? byKey.get(seriesKey(meta.id, activeGroup.key)) : undefined;

  // ---- one-year scorecard ------------------------------------------------
  const scorecard = useMemo(() => {
    return indicators
      .map((ind) => {
        // Prefer the indicator's headline sub-measure; fall back to whatever exists.
        const candidates = [ind.primaryGroup, ...ind.groups.map((g) => g.key)];
        for (const key of candidates) {
          const s = byKey.get(seriesKey(ind.id, key));
          const point = s?.points.find((p) => p.ffy === ffy);
          if (point) {
            const prior = s!.points.find((p) => p.ffy === ffy - 1);
            const g = ind.groups.find((x) => x.key === key);
            return { ind, group: g, point, prior, direction: g?.direction ?? ind.direction };
          }
        }
        return { ind, group: undefined, point: undefined, prior: undefined, direction: ind.direction };
      })
      .filter((r) => r.point);
  }, [indicators, byKey, ffy]);

  const judged = scorecard.filter((r) => r.point!.met != null);
  const metCount = judged.filter((r) => r.point!.met === true).length;
  const determination = state.determinations.find((d) => d.ffy === ffy);

  return (
    <>
      <section className="card" id="determinations" aria-labelledby="determinations-h">
        <h3 id="determinations-h">OSEP determination, year by year</h3>
        <p className="caption">
          Each year OSEP judges every state on its results and compliance and issues one of four determinations. This is
          the federal government&apos;s own summary verdict on {state.entity.name}.
        </p>
        {state.determinations.length ? (
          <ul className="spp-det-row" role="list">
            {state.determinations.map((d) => (
              <li key={d.ffy}>
                <span className="spp-det-year">{ffyLabel(d.ffy)}</span>
                <DeterminationChip value={d.determination} />
                {d.rdaPercentage != null ? <span className="spp-det-pct">{sppPct(d.rdaPercentage)}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="spp-empty">No determinations in the ingested years.</p>
        )}
        <p className="source-note">
          Determinations are embedded in the reports from FFY 2021 onward; the FFY 2019 and 2020 documents do not carry
          them. The percentage is the state&apos;s overall Results-Driven Accountability score.
        </p>
      </section>

      {/* ---- View 2: one state, one year ---- */}
      <section className="card" id="year" aria-labelledby="year-h">
        <div className="spp-card-head">
          <div>
            <h3 id="year-h">Every indicator in one year</h3>
            <p className="caption">
              How {state.entity.name} performed against each of its own targets in a single reporting year.
            </p>
          </div>
          <label className="spp-control">
            <span>Year</span>
            <select value={ffy} onChange={(e) => setFfy(Number(e.target.value))}>
              {ffys.map((y) => (
                <option key={y} value={y}>
                  {ffyLong(y)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <div className="stat">
            <div className="num">
              {metCount}
              <span className="of">/{judged.length}</span>
            </div>
            <div className="lbl">Targets met in {ffyLabel(ffy)}</div>
          </div>
          <div className="stat">
            <div className="num">{scorecard.length}</div>
            <div className="lbl">Indicators reported</div>
          </div>
          {determination ? (
            <div className="stat">
              <div className="num small">
                <DeterminationChip value={determination.determination} />
              </div>
              <div className="lbl">OSEP determination</div>
            </div>
          ) : null}
        </div>

        <div className="spp-table-wrap">
          <table className="spp-table">
            <caption className="sr-only">
              {state.entity.name} SPP/APR indicators for {ffyLong(ffy)}
            </caption>
            <thead>
              <tr>
                <th scope="col">Indicator</th>
                <th scope="col" className="num-col">
                  Reported
                </th>
                <th scope="col" className="num-col">
                  Target
                </th>
                <th scope="col" className="num-col">
                  vs. prior year
                </th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {scorecard.map(({ ind, group: g, point, prior, direction }) => {
                const p = point!;
                const delta = p.actual != null && prior?.actual != null ? p.actual - prior.actual : null;
                return (
                  <tr key={ind.id}>
                    <th scope="row">
                      <a href={sppIndicatorHref(ind.id)}>
                        <span className="spp-ind-id">{ind.id}</span> {ind.short}
                      </a>
                      {g && g.key !== "_" ? <span className="spp-sub">{g.label}</span> : null}
                    </th>
                    <td className="num-col strong">
                      {p.actual != null ? sppPct(p.actual) : <span title={p.actualRaw ?? undefined}>—</span>}
                    </td>
                    <td className="num-col">{sppPct(p.target)}</td>
                    <td className="num-col">
                      {delta == null ? (
                        "—"
                      ) : (
                        <span className={improved(delta, direction) ? "up" : delta === 0 ? "" : "down"}>
                          {sppDelta(delta)}
                        </span>
                      )}
                    </td>
                    <td>
                      <MetChip point={p} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="source-note">
          Values are the state&apos;s headline sub-measure for each indicator. &ldquo;vs. prior year&rdquo; is coloured by
          whether the move went the right way for that measure, which is not always upward.{" "}
          <a href={SPP_SOURCE_URL}>{SPP_SOURCE}</a>.
        </p>
      </section>

      {/* ---- View 1: one state, over time ---- */}
      <section className="card" id="trend" aria-labelledby="trend-h">
        <div className="spp-card-head">
          <div>
            <h3 id="trend-h">One indicator over time</h3>
            <p className="caption">
              {state.entity.name}&apos;s reported value against the target it set, for every year the reports cover.
            </p>
          </div>
          <div className="spp-controls">
            <label className="spp-control">
              <span>Indicator</span>
              <select
                value={indicatorId}
                onChange={(e) => {
                  setIndicatorId(e.target.value);
                  setGroup(null);
                }}
              >
                {indicators.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.id} · {i.short}
                  </option>
                ))}
              </select>
            </label>
            {meta && meta.groups.length > 1 ? (
              <label className="spp-control">
                <span>Sub-measure</span>
                <select value={activeGroup?.key ?? ""} onChange={(e) => setGroup(e.target.value)}>
                  {meta.groups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </div>

        {meta ? (
          <>
            <p className="spp-ind-title">
              <strong>
                Indicator {meta.id}: {meta.title}
              </strong>
              {meta.kind ? <span className={`spp-kind ${meta.kind}`}>{meta.kind}</span> : null}
            </p>

            {trendSeries ? (
              <TargetTrend
                points={trendSeries.points}
                direction={activeGroup?.direction ?? meta.direction}
                label={`${state.entity.name}, indicator ${meta.id}`}
              />
            ) : (
              <p className="spp-empty">This jurisdiction has no reported values for that sub-measure.</p>
            )}

            {trendSeries ? <YearTable points={trendSeries.points} /> : null}

            {meta.seriesStartsAt ? (
              <p className="source-note">
                Shown from {ffyLabel(meta.seriesStartsAt)} onward: OSEP reassigned indicator 3&apos;s sub-parts in FFY
                2020, so earlier years labelled &ldquo;{meta.id}&rdquo; measured something else.
              </p>
            ) : null}
            <ComparabilityNote meta={meta} />
          </>
        ) : null}
      </section>
    </>
  );
}

function MetChip({ point }: { point: Point }) {
  const note = metSourceNote(point.metSource);
  const cls = point.met === true ? "met" : point.met === false ? "missed" : "unknown";
  return (
    <span className={`spp-chip ${cls}`} title={note ?? undefined}>
      {metLabel(point.met, point.metSource)}
      {point.metSource === "computed" ? <abbr title={note ?? undefined}>*</abbr> : null}
    </span>
  );
}

/** The numbers behind the line, including the counts that produced them. */
function YearTable({ points }: { points: Point[] }) {
  const rows = [...points].sort((a, b) => b.ffy - a.ffy);
  return (
    <details className="spp-details">
      <summary>Show the numbers</summary>
      <div className="spp-table-wrap">
        <table className="spp-table">
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col" className="num-col">
                Reported
              </th>
              <th scope="col" className="num-col">
                Target
              </th>
              <th scope="col" className="num-col">
                Numerator
              </th>
              <th scope="col" className="num-col">
                Denominator
              </th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.ffy}>
                <th scope="row">{ffyLong(p.ffy)}</th>
                <td className="num-col strong">{p.actual != null ? sppPct(p.actual) : (p.actualRaw ?? "—")}</td>
                <td className="num-col">{sppPct(p.target)}</td>
                <td className="num-col">{p.numerator?.toLocaleString("en-US") ?? "—"}</td>
                <td className="num-col">{p.denominator?.toLocaleString("en-US") ?? "—"}</td>
                <td>
                  <MetChip point={p} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="source-note">
        Counts appear only for the year each report covers; earlier years are the values later reports restate, which
        carry the percentage but not the underlying counts.
      </p>
    </details>
  );
}
