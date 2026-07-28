"use client";

/**
 * Client-side access to the comparison cube.
 *
 * Fetched once per session from public/data/series.json and shared through a
 * module-level promise, so ten components asking for it cause one request. The
 * static export has no API to query, so this file *is* the query layer:
 * everything comparison needs is looked up out of the in-memory cube.
 */

import { useEffect, useState } from "react";
import type { MetricDef, Series } from "./types";

let pending: Promise<Series> | null = null;

export function loadSeries(): Promise<Series> {
  if (!pending) {
    // next/link handles basePath for navigation, but a raw fetch does not.
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    pending = fetch(`${base}/data/series.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`series.json: ${res.status} ${res.statusText}`);
        return res.json() as Promise<Series>;
      })
      .catch((err) => {
        pending = null; // let a later mount retry rather than caching the failure
        throw err;
      });
  }
  return pending;
}

export interface SeriesState {
  series: Series | null;
  error: string | null;
}

export function useSeries(): SeriesState {
  const [state, setState] = useState<SeriesState>({ series: null, error: null });
  useEffect(() => {
    let live = true;
    loadSeries().then(
      (series) => live && setState({ series, error: null }),
      (err: Error) => live && setState({ series: null, error: err.message }),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export interface Cell {
  value: number | null;
  /** True when OSEP withheld this for privacy — distinct from never collected. */
  suppressed: boolean;
}

export function cellAt(series: Series, metricId: string, fips: string, year: number): Cell {
  const i = series.years.indexOf(year);
  if (i === -1) return { value: null, suppressed: false };
  return {
    value: series.values[metricId]?.[fips]?.[i] ?? null,
    suppressed: series.suppressed[metricId]?.[fips]?.includes(i) ?? false,
  };
}

/** One jurisdiction's full run of a metric, for trend lines. */
export function trendOf(series: Series, metricId: string, fips: string) {
  const row = series.values[metricId]?.[fips];
  return series.years.map((year, i) => ({ year, value: row?.[i] ?? null }));
}

/**
 * The metric each profile card leads with — what its "Compare" link opens and
 * what its peer strip reports. Mirrors HEADLINE_METRIC_BY_COLLECTION in
 * ingest/derive/metrics.ts.
 */
export const HEADLINE_METRIC: Record<string, string> = {
  "child-count-environments": "identification_rate",
  exiting: "graduation_rate",
  discipline: "removals_per_1000_served",
  personnel: "students_per_sped_teacher",
  "dispute-resolution": "complaints_per_10k_served",
};

export function metricById(series: Series, id: string | null): MetricDef | null {
  if (!id) return null;
  return series.metrics.find((m) => m.id === id) ?? null;
}

export function jurisdictionName(series: Series, fips: string): string {
  return series.jurisdictions.find((j) => j.fips === fips)?.name ?? fips;
}

/**
 * Every jurisdiction ranked on one metric-year, best first where the metric has
 * a direction and descending by value where it doesn't. The national rollup is
 * excluded from the ranking itself — it is an aggregate of the others, not a
 * peer competing with them — but returned alongside as a reference line.
 */
export function ranking(series: Series, metric: MetricDef, year: number) {
  const rows = series.jurisdictions
    .filter((j) => j.fips !== "US")
    .map((j) => ({ jurisdiction: j, ...cellAt(series, metric.id, j.fips, year) }))
    .filter((r) => r.value != null || r.suppressed);

  const ranked = rows
    .filter((r) => r.value != null)
    .sort((a, b) => (metric.higherIsBetter === false ? a.value! - b.value! : b.value! - a.value!))
    .map((r, i) => ({ ...r, rank: i + 1 }));

  return {
    rows: [...ranked, ...rows.filter((r) => r.value == null).map((r) => ({ ...r, rank: null }))],
    total: ranked.length,
    national: cellAt(series, metric.id, "US", year),
  };
}
