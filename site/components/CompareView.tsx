"use client";

/**
 * One measure, many jurisdictions, all years.
 *
 * The profile pages answer "tell me about this place". This is the transposed
 * question — where a place sits among all of them — so it reads entirely out of
 * the comparison cube rather than any single profile. Everything that determines
 * what you see is in the URL, which means a view worth showing someone is a link.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { TrendChart } from "./TrendChart";
import { MetricPicker } from "./MetricPicker";
import { RankTable } from "./RankTable";
import { CovidDisciplineNote, DataNote } from "./DataNote";
import { formatMetric, schoolYear } from "@/lib/format";
import { cellAt, metricById, trendOf, useSeries } from "@/lib/series";
import { compareHref, parseCompareScope, resolveYear } from "@/lib/scope";
import type { MetricDef, Series } from "@/lib/types";

const DEFAULT_METRIC = "identification_rate";

export function CompareView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { series, error } = useSeries();
  const compare = parseCompareScope(searchParams);

  if (error) {
    return (
      <div className="intro">
        <h2>Comparison data unavailable</h2>
        <p>Could not load the comparison dataset: {error}</p>
      </div>
    );
  }
  if (!series) {
    return (
      <div className="intro">
        <h2>Compare jurisdictions</h2>
        <p>Loading comparison data…</p>
      </div>
    );
  }

  const metric = metricById(series, compare.metric) ?? metricById(series, DEFAULT_METRIC)!;
  const collectionYears = series.collectionYears[metric.collection];
  const { year, substituted } = resolveYear(collectionYears, compare.year);

  const push = (patch: Partial<Parameters<typeof compareHref>[0]>) =>
    router.push(
      compareHref({
        jurisdictions: compare.jurisdictions,
        metric: metric.id,
        year: compare.year,
        mode: compare.mode,
        ...patch,
      }),
    );

  const lines = compare.jurisdictions.map((fips, i) => ({
    label: series.jurisdictions.find((j) => j.fips === fips)?.usps ?? fips,
    points: trendOf(series, metric.id, fips),
    tone: i + 1,
  }));

  return (
    <>
      <div className="intro">
        <h2>Compare jurisdictions</h2>
        <p>
          Pick a measure and up to six jurisdictions. Use the bar above to change which places and which school year
          you are looking at — every choice is in the address bar, so the view is shareable.
        </p>
      </div>

      <div className="compare-grid">
        <aside className="compare-side">
          <MetricPicker
            metrics={series.metrics}
            selected={metric}
            mode={compare.mode}
            collectionYears={series.collectionYears}
            year={compare.year}
            onSelect={(id) => push({ metric: id })}
            onModeChange={(mode) => push({ mode })}
          />
        </aside>

        <div className="compare-main">
          <section className="card">
            <div className="card-head">
              <div>
                <h3>{metric.label}</h3>
                <p className="card-scope">
                  {compare.jurisdictions.length} jurisdiction{compare.jurisdictions.length === 1 ? "" : "s"}
                  {year != null ? <> · {schoolYear(year)}</> : null}
                </p>
              </div>
              {year != null ? (
                <DownloadButton series={series} metric={metric} jurisdictions={compare.jurisdictions} year={year} />
              ) : null}
            </div>

            <p className="caption">{metric.about}</p>
            {metric.denominator ? <p className="cmp-denom">Reported {metric.denominator}.</p> : null}

            {substituted && compare.year != null ? (
              <p className="year-note">
                This measure isn’t published for {schoolYear(compare.year)} — showing {schoolYear(year!)}, the most
                recent year available.
              </p>
            ) : null}

            {year === 2021 && metric.collection === "discipline" ? <CovidDisciplineNote /> : null}

            <div style={{ marginTop: 8 }}>
              <TrendChart
                series={lines}
                showArea={lines.length === 1}
                format={(v) => formatMetric(v, metric.unit)}
                height={180}
                caption={`${metric.short} over time`}
              />
            </div>

            {year != null ? <CurrentValues series={series} metric={metric} jurisdictions={compare.jurisdictions} year={year} /> : null}

            {compare.jurisdictions.length === 1 ? (
              <DataNote>
                Only one jurisdiction selected. Add more in the bar above to see them on the same axes.
              </DataNote>
            ) : null}
          </section>

          {year != null ? (
            <section className="card">
              <RankTable series={series} metric={metric} year={year} selected={compare.jurisdictions} />
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** The selected jurisdictions' values for the chosen year, spelled out. */
function CurrentValues({
  series,
  metric,
  jurisdictions,
  year,
}: {
  series: Series;
  metric: MetricDef;
  jurisdictions: string[];
  year: number;
}) {
  return (
    <ul className="cmp-list" role="list" style={{ marginTop: 14 }}>
      {jurisdictions.map((fips, i) => {
        const cell = cellAt(series, metric.id, fips, year);
        return (
          <li key={fips} className={"cmp-item" + (i === 0 ? " primary" : "")}>
            <span className="cmp-swatch" style={{ background: `var(--series-${i + 1})` }} aria-hidden="true" />
            <span className="cmp-name">{series.jurisdictions.find((j) => j.fips === fips)?.name ?? fips}</span>
            <span className="cmp-value">
              {cell.suppressed ? <em className="withheld">withheld</em> : formatMetric(cell.value, metric.unit)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Export exactly what is on screen. Built from the same cube the charts read, so
 * a downloaded file can never disagree with the page that produced it.
 */
function DownloadButton({
  series,
  metric,
  jurisdictions,
  year,
}: {
  series: Series;
  metric: MetricDef;
  jurisdictions: string[];
  year: number;
}) {
  const download = () => {
    const header = ["jurisdiction", "fips", ...series.years.map(String)];
    const lines = [header.join(",")];
    for (const fips of jurisdictions) {
      const j = series.jurisdictions.find((x) => x.fips === fips);
      const row = trendOf(series, metric.id, fips).map((p) => (p.value == null ? "" : String(p.value)));
      lines.push([`"${j?.name ?? fips}"`, fips, ...row].join(","));
    }
    const blob = new Blob(
      [`# ${metric.label}\n# ${metric.denominator ?? "count"}\n# IDEA Section 618, U.S. Dept. of Education\n${lines.join("\n")}\n`],
      { type: "text/csv" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${metric.id}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button type="button" className="card-compare" onClick={download}>
      Download CSV
    </button>
  );
}
