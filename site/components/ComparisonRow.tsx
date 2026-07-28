"use client";

/**
 * A metric held against its peers.
 *
 * The primary jurisdiction comes first and everything else is stated as a
 * difference from it, because "13.3%" alone is not a finding — "13.3%, 1.2
 * points below the national rate" is. The national total is shown even when the
 * reader has picked no peers, since it is the one comparison that is always
 * meaningful and costs nothing.
 *
 * A withheld value renders as "withheld", never as a gap and never as zero.
 */

import { formatDelta, formatMetric } from "@/lib/format";
import { cellAt } from "@/lib/series";
import type { MetricDef, Series } from "@/lib/types";

export function ComparisonRow({
  series,
  metric,
  jurisdictions,
  year,
}: {
  series: Series;
  metric: MetricDef;
  /** Primary first; the rest are compared against it. */
  jurisdictions: string[];
  year: number;
}) {
  const cells = jurisdictions.map((fips) => ({
    fips,
    name: series.jurisdictions.find((j) => j.fips === fips)?.name ?? fips,
    ...cellAt(series, metric.id, fips, year),
  }));
  if (cells.length < 2) return null;

  const primary = cells[0]!;

  return (
    <div className="cmp">
      <p className="cmp-metric">{metric.short}</p>
      <ul className="cmp-list" role="list">
        {cells.map((c, i) => {
          const delta =
            i > 0 && c.value != null && primary.value != null
              ? formatDelta(c.value, primary.value, metric.unit)
              : null;
          return (
            <li key={c.fips} className={"cmp-item" + (i === 0 ? " primary" : "")}>
              <span className="cmp-swatch" style={{ background: `var(--series-${i + 1})` }} aria-hidden="true" />
              <span className="cmp-name">{c.name}</span>
              <span className="cmp-value">
                {c.suppressed ? <em className="withheld">withheld</em> : formatMetric(c.value, metric.unit)}
              </span>
              {delta ? (
                <span className="cmp-delta" title={`${delta} compared with ${primary.name}`}>
                  {delta}
                  <span className="sr-only"> compared with {primary.name}</span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {metric.denominator ? <p className="cmp-denom">Reported {metric.denominator}.</p> : null}
    </div>
  );
}
