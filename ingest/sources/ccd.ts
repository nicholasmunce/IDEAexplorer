/**
 * NCES Common Core of Data (CCD) enrollment, via the Urban API.
 * Used purely as a DENOMINATOR: total public-school enrollment for a state-year,
 * so special-education counts can be shown as rates ("X% of students") rather
 * than bare numbers a public audience can't contextualize.
 */

import { ALL_STATE_FIPS, STATES, type NormalizedRecord } from "../schema.ts";

const BASE = "https://educationdata.urban.org/api/v1";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";

interface Page {
  next: string | null;
  results: { enrollment: number }[];
}

async function fetchOneYear(year: number, fips: string): Promise<number> {
  const fipsParam = String(Number(fips));
  let url: string | null = `${BASE}/schools/ccd/enrollment/${year}/grade-99/race/sex/?fips=${fipsParam}&race=99&sex=99`;
  let total = 0;
  while (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`CCD enrollment ${res.status} ${res.statusText} for ${url}`);
    const page = (await res.json()) as Page;
    for (const r of page.results) {
      if (typeof r.enrollment === "number" && r.enrollment > 0) total += r.enrollment;
    }
    url = page.next;
  }
  return total;
}

/**
 * Total public-school enrollment for a state, preferring `year` but falling
 * back to the most recent earlier year that exists. CCD publishes a year or two
 * behind the IDEA collection, so an exact-year match isn't always available.
 * Returns the year actually used so callers can disclose any gap.
 */
export async function fetchStateEnrollment(
  year: number,
  fips: string,
  maxLookback = 3,
): Promise<{ year: number; value: number }> {
  let lastErr: unknown;
  for (let y = year; y >= year - maxLookback; y--) {
    try {
      return { year: y, value: await fetchOneYear(y, fips) };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// ---------------------------------------------------------------------------
// Bulk path — every state in one pass, for the 618 pipeline.
// ---------------------------------------------------------------------------

interface DistrictRow {
  fips: number;
  enrollment: number | null;
}

/**
 * Enrollment for every state in one CCD year, keyed by zero-padded FIPS.
 *
 * Uses the *district* endpoint rather than the school endpoint: ~18.5k districts
 * nationally at a 10,000-row page size is two requests for all 51 jurisdictions,
 * where the school endpoint needs ~10k rows per state. Urban suppresses some
 * district cells with negative sentinels (-1 missing, -2 n/a, -3 suppressed),
 * which are skipped rather than summed.
 */
export async function fetchEnrollmentByFips(ccdYear: number): Promise<Map<string, number>> {
  let url: string | null =
    `${BASE}/school-districts/ccd/enrollment/${ccdYear}/grade-99/race/sex/?race=99&sex=99`;
  const byFips = new Map<string, number>();
  while (url) {
    // The host 403s default agents, same as the OSEP CSV endpoints.
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`CCD enrollment ${res.status} ${res.statusText} for ${url}`);
    const page = (await res.json()) as { next: string | null; results: DistrictRow[] };
    for (const r of page.results) {
      if (typeof r.enrollment !== "number" || r.enrollment <= 0) continue;
      const fips = String(r.fips).padStart(2, "0");
      byFips.set(fips, (byFips.get(fips) ?? 0) + r.enrollment);
    }
    url = page.next;
  }
  if (byFips.size === 0) throw new Error(`CCD enrollment ${ccdYear}: no rows`);
  return byFips;
}

/**
 * Urban's CCD `year` is the school year's *fall* year; every IDEA 618 record here
 * is keyed on the *spring* year. So 2022-23 is CCD 2022 and IDEA 2023.
 */
export const ccdYearForIdeaYear = (ideaYear: number): number => ideaYear - 1;

export interface EnrollmentYear {
  /** IDEA (spring) year these records are keyed on. */
  ideaYear: number;
  /** CCD (fall) year the numbers actually came from — may lag when unpublished. */
  ccdYear: number;
  records: NormalizedRecord[];
}

/**
 * Total public-school enrollment as {@link NormalizedRecord}s, one per state per
 * requested IDEA year, so enrollment flows through the same facts/derive path as
 * every 618 collection and can serve as a denominator for identification rates.
 *
 * CCD publishes a year or two behind IDEA, so a year with no CCD file falls back
 * to the most recent earlier one; the year actually used is returned alongside so
 * callers (and ultimately the UI) can disclose the gap rather than hide it.
 */
export async function fetchEnrollmentRecords(
  ideaYears: number[],
  maxLookback = 3,
): Promise<EnrollmentYear[]> {
  const stateFips = new Set(ALL_STATE_FIPS);
  const uspsByFips = new Map(Object.entries(STATES).map(([usps, m]) => [m.fips, usps]));
  const cache = new Map<number, Map<string, number> | null>();
  const failures: string[] = [];

  const load = async (ccdYear: number) => {
    if (!cache.has(ccdYear)) {
      try {
        cache.set(ccdYear, await fetchEnrollmentByFips(ccdYear));
      } catch (err) {
        // A missing recent year is expected (CCD lags IDEA); a missing year
        // everywhere is a real failure, so keep the reason for the throw below.
        failures.push(`${ccdYear}: ${(err as Error).message}`);
        cache.set(ccdYear, null);
      }
    }
    return cache.get(ccdYear) ?? null;
  };

  const out: EnrollmentYear[] = [];
  for (const ideaYear of ideaYears) {
    const wanted = ccdYearForIdeaYear(ideaYear);
    for (let ccdYear = wanted; ccdYear >= wanted - maxLookback; ccdYear--) {
      const byFips = await load(ccdYear);
      if (!byFips) continue;
      const records: NormalizedRecord[] = [];
      for (const [fips, value] of byFips) {
        if (!stateFips.has(fips)) continue;
        records.push({
          stateFips: fips,
          state: uspsByFips.get(fips) ?? fips,
          year: ideaYear,
          source: "nces-ccd",
          dataset: "enrollment",
          metric: "total_enrollment",
          geoLevel: "state",
          // Which CCD vintage this actually is, for disclosure when it lags.
          subgroup: `ccd_${ccdYear}`,
          value,
          suppressed: false,
        });
      }
      if (records.length) {
        out.push({ ideaYear, ccdYear, records });
        break;
      }
    }
  }
  if (!out.length) {
    throw new Error(`CCD enrollment: no year resolved for ${ideaYears.join(", ")} — ${failures.join("; ")}`);
  }
  return out;
}
