/**
 * NCES Common Core of Data (CCD) enrollment, via the Urban API.
 * Used purely as a DENOMINATOR: total public-school enrollment for a state-year,
 * so special-education counts can be shown as rates ("X% of students") rather
 * than bare numbers a public audience can't contextualize.
 */

const BASE = "https://educationdata.urban.org/api/v1";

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
