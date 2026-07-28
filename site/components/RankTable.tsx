"use client";

/**
 * Every jurisdiction on one metric, ranked.
 *
 * This exists because picking peers presumes you already know who to compare
 * with. The ranking answers "where does my state actually sit?" without that
 * knowledge — selected rows are pinned to the top and highlighted in place, so
 * the reader sees both the answer and the distribution it came from.
 *
 * Ranking is suppressed where the metric has no good direction (identification
 * rate, complaint rates): ordering those would imply a scoreboard that the data
 * does not support, so they sort by value and the rank column stays empty.
 */

import Link from "next/link";
import { formatMetric } from "@/lib/format";
import { ranking } from "@/lib/series";
import { profileHref } from "@/lib/scope";
import type { MetricDef, Series } from "@/lib/types";

export function RankTable({
  series,
  metric,
  year,
  selected,
}: {
  series: Series;
  metric: MetricDef;
  year: number;
  selected: string[];
}) {
  const { rows, total, national } = ranking(series, metric, year);
  const ranked = metric.higherIsBetter !== undefined;

  // Selected jurisdictions first, in the order chosen, then everyone else.
  const pinned = selected
    .map((fips) => rows.find((r) => r.jurisdiction.fips === fips))
    .filter((r): r is (typeof rows)[number] => Boolean(r));
  const rest = rows.filter((r) => !selected.includes(r.jurisdiction.fips));

  const max = Math.max(...rows.map((r) => r.value ?? 0), national.value ?? 0, 1);

  const Row = ({ r, isSelected }: { r: (typeof rows)[number]; isSelected: boolean }) => {
    const tone = isSelected ? selected.indexOf(r.jurisdiction.fips) + 1 : 0;
    return (
      <tr className={isSelected ? "rt-selected" : undefined}>
        <td className="rt-rank">{ranked && r.rank != null ? r.rank : ""}</td>
        <th scope="row" className="rt-name">
          {isSelected ? (
            <span className="rt-swatch" style={{ background: `var(--series-${tone})` }} aria-hidden="true" />
          ) : null}
          <Link href={profileHref({ fips: r.jurisdiction.fips, peers: [], year })}>{r.jurisdiction.name}</Link>
        </th>
        <td className="rt-bar" aria-hidden="true">
          <span className="rt-track">
            <span
              className="rt-fill"
              style={{
                width: `${(((r.value ?? 0) / max) * 100).toFixed(1)}%`,
                background: isSelected ? `var(--series-${tone})` : "var(--line)",
              }}
            />
          </span>
        </td>
        <td className="rt-value">
          {r.suppressed ? <em className="withheld">withheld</em> : formatMetric(r.value, metric.unit)}
        </td>
      </tr>
    );
  };

  return (
    <div className="rt">
      <div className="rt-head">
        <h3 className="rt-title">All jurisdictions · {metric.short}</h3>
        <p className="rt-sub">
          {ranked
            ? `Ranked best first across ${total} jurisdictions.`
            : `Sorted by value across ${total} jurisdictions — this measure has no better or worse direction, so it isn’t ranked.`}
          {national.value != null ? ` National: ${formatMetric(national.value, metric.unit)}.` : ""}
        </p>
      </div>
      <div className="rt-scroll">
        <table className="rt-table">
          <caption className="sr-only">
            {metric.label} by jurisdiction, {year}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="rt-rank">
                {ranked ? "#" : ""}
              </th>
              <th scope="col">Jurisdiction</th>
              <th scope="col">
                <span className="sr-only">Relative size</span>
              </th>
              <th scope="col" className="rt-value">
                {metric.short}
              </th>
            </tr>
          </thead>
          <tbody>
            {pinned.map((r) => (
              <Row key={r.jurisdiction.fips} r={r} isSelected />
            ))}
            {pinned.length ? (
              <tr className="rt-divider">
                <td colSpan={4} />
              </tr>
            ) : null}
            {rest.map((r) => (
              <Row key={r.jurisdiction.fips} r={r} isSelected={false} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
