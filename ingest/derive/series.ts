/**
 * The comparison cube: every registered metric, for every jurisdiction, for
 * every year, in one small file.
 *
 * The per-jurisdiction profiles answer "tell me about this place". Comparison
 * asks the transposed question — "where does this place sit among all of them" —
 * which needs every jurisdiction at once. The site is a static export with no
 * API, so that has to ship as a single fetchable payload rather than a query.
 *
 * It stays small by being a dense numeric cube: metrics × jurisdictions × years
 * with no repeated keys, roughly 25 × 52 × 7 values.
 */

import { METRICS, SECTION_BY_COLLECTION, type MetricDef } from "./metrics.ts";
import type { Profile } from "./profile.ts";
import type { StateRef } from "../schema.ts";

/** A metric as it ships to the browser — the registry minus its accessor. */
export type SerializedMetric = Omit<MetricDef, "get">;

export interface Series {
  generatedAt: string;
  /** Ascending; every value array is indexed by position in this list. */
  years: number[];
  jurisdictions: StateRef[];
  metrics: SerializedMetric[];
  /** Which years each collection actually published, for honest empty states. */
  collectionYears: Record<string, number[]>;
  /** metricId -> fips -> value per year (null when absent or withheld). */
  values: Record<string, Record<string, (number | null)[]>>;
  /**
   * metricId -> fips -> indices into `years` where the value is null *because
   * OSEP withheld it for privacy*. Sparse: only non-empty entries appear. Lets
   * the UI say "withheld" instead of showing a gap, and never a zero.
   */
  suppressed: Record<string, Record<string, number[]>>;
}

/**
 * Trim float noise before serializing. A rate of 0.13282716049382716 carries no
 * more information than 0.132827 but costs 11 extra bytes in every one of the
 * ~9,000 cells; six significant figures is far finer than any published 618
 * figure. Counts are integers and pass through untouched.
 */
function round(v: number | null): number | null {
  if (v == null || Number.isInteger(v)) return v;
  return Number(v.toPrecision(6));
}

/** Whether this metric's underlying field was withheld for this jurisdiction-year. */
function isSuppressed(profile: Profile, metric: MetricDef, year: number): boolean {
  if (!metric.suppressionKey) return false;
  const sectionKey = SECTION_BY_COLLECTION[metric.collection];
  if (!sectionKey) return false;
  const section = profile[sectionKey];
  if (!section || typeof section !== "object" || !("byYear" in section)) return false;
  const entry = (section.byYear as Record<number, { suppressed?: string[] }>)[year];
  return entry?.suppressed?.includes(metric.suppressionKey) === true;
}

export function buildSeries(profiles: Profile[]): Series {
  const years = [
    ...new Set(profiles.flatMap((p) => Object.values(p.collections).flatMap((c) => c.years))),
  ].sort((a, b) => a - b);

  const collectionYears: Record<string, number[]> = {};
  for (const p of profiles) {
    for (const [id, c] of Object.entries(p.collections)) {
      const merged = new Set([...(collectionYears[id] ?? []), ...c.years]);
      collectionYears[id] = [...merged].sort((a, b) => a - b);
    }
  }

  const values: Series["values"] = {};
  const suppressed: Series["suppressed"] = {};

  for (const metric of METRICS) {
    const perFips: Record<string, (number | null)[]> = {};
    const supPerFips: Record<string, number[]> = {};
    for (const profile of profiles) {
      const row = years.map((y) => round(metric.get(profile, y)));
      const withheld = years.flatMap((y, i) => (isSuppressed(profile, metric, y) ? [i] : []));
      // Skip jurisdictions with nothing at all — keeps the cube sparse where a
      // collection simply doesn't reach a place. A withheld value is not
      // nothing, though, so those rows stay.
      if (row.every((v) => v == null) && !withheld.length) continue;
      perFips[profile.state.fips] = row;
      if (withheld.length) supPerFips[profile.state.fips] = withheld;
    }
    values[metric.id] = perFips;
    if (Object.keys(supPerFips).length) suppressed[metric.id] = supPerFips;
  }

  const jurisdictions = profiles
    .map((p) => p.state)
    .sort((a, b) => (a.fips === "US" ? -1 : b.fips === "US" ? 1 : a.name.localeCompare(b.name)));

  return {
    generatedAt: new Date().toISOString(),
    years,
    jurisdictions,
    metrics: METRICS.map(({ get: _get, ...rest }) => rest),
    collectionYears,
    values,
    suppressed,
  };
}
