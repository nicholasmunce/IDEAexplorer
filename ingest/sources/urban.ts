/**
 * Fetcher for the Urban Institute Education Data Portal API.
 * https://educationdata.urban.org/documentation/
 *
 * This is our programmatic source for CRDC (Civil Rights Data Collection)
 * metrics disaggregated by `disability`, which gives a special-education view
 * (students served under IDEA vs Section 504) at the school level. We page
 * through results filtered by state FIPS and normalize into NormalizedRecord.
 */

import {
  CRDC_DISABILITY,
  CRDC_SEX,
  URBAN_SENTINELS,
  URBAN_SUPPRESSED,
  type NormalizedRecord,
} from "../schema.ts";

const BASE = "https://educationdata.urban.org/api/v1";

/** A CRDC dataset we know how to normalize. */
interface UrbanDataset {
  /** Stable id used in output paths/records. */
  id: string;
  /** Human label. */
  label: string;
  /** Path template under BASE; {year} is substituted. */
  path: (year: number) => string;
  /** Metric name in the normalized record. */
  metric: string;
  /** Field in each API record holding the value. */
  valueField: string;
}

/**
 * Special-education-relevant CRDC datasets. All are disaggregated by
 * disability/sex, so every record carries a normalized disability bucket.
 * Add more endpoints here as the project grows — the normalizer is shared.
 */
export const URBAN_DATASETS: UrbanDataset[] = [
  {
    id: "crdc-enrollment",
    label: "CRDC enrollment by disability and sex",
    path: (y) => `schools/crdc/enrollment/${y}/disability/sex/`,
    metric: "enrollment",
    valueField: "enrollment_crdc",
  },
  {
    id: "crdc-chronic-absenteeism",
    label: "CRDC chronic absenteeism by disability and sex",
    path: (y) => `schools/crdc/chronic-absenteeism/${y}/disability/sex/`,
    metric: "chronically_absent",
    valueField: "students_chronically_absent",
  },
];

interface UrbanPage {
  count: number;
  next: string | null;
  results: Record<string, unknown>[];
}

async function fetchJson(url: string): Promise<UrbanPage> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Urban API ${res.status} ${res.statusText} for ${url}`);
  return (await res.json()) as UrbanPage;
}

/** Page through every result for a dataset, filtered to one state FIPS. */
async function* paginate(dataset: UrbanDataset, year: number, fips: string) {
  // Urban accepts fips without a leading zero (6, not 06).
  const fipsParam = String(Number(fips));
  let url: string | null = `${BASE}/${dataset.path(year)}?fips=${fipsParam}`;
  while (url) {
    const page: UrbanPage = await fetchJson(url);
    for (const row of page.results) yield row;
    url = page.next;
  }
}

/** Fetch and normalize one Urban dataset for one state-year (school level). */
export async function fetchUrbanDataset(
  dataset: UrbanDataset,
  opts: { year: number; fips: string; state: string },
): Promise<NormalizedRecord[]> {
  const out: NormalizedRecord[] = [];
  for await (const row of paginate(dataset, opts.year, opts.fips)) {
    const disabilityCode = Number(row["disability"]);
    const disability = CRDC_DISABILITY[disabilityCode];
    if (!disability) continue; // skip codes we don't model (e.g. -1/-2)

    const raw = Number(row[dataset.valueField]);
    const suppressed = raw === URBAN_SUPPRESSED;
    const value = Number.isNaN(raw) || URBAN_SENTINELS.has(raw) ? null : raw;

    out.push({
      stateFips: opts.fips,
      state: opts.state,
      year: opts.year,
      source: "urban-crdc",
      dataset: dataset.id,
      metric: dataset.metric,
      geoLevel: "school",
      geoId: typeof row["ncessch"] === "string" ? (row["ncessch"] as string) : String(row["ncessch"]),
      disability,
      sex: CRDC_SEX[Number(row["sex"])] ?? "total",
      value,
      suppressed,
    });
  }
  return out;
}
