/**
 * Resolve IDEA Section 618 file URLs from the data.ed.gov CKAN API instead of
 * hardcoding them. Each 618 collection is a CKAN "package" whose resources are
 * the per-year CSVs; we read the resource list and map each to its school-year
 * spring-year (e.g. the "2023-2024" / "2023-24" / "2024" resource -> 2024).
 *
 * Resolved catalogs are cached to data/catalog.json for provenance and so a
 * re-run is reproducible without re-querying CKAN.
 */

const CKAN = "https://data.ed.gov/api/3/action/package_show";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";

export interface CatalogEntry {
  /** School-year spring year, e.g. 2024 for the 2023-24 collection. */
  year: number;
  /** Direct CSV download URL. */
  url: string;
  /** The CKAN resource display name (e.g. "2023-2024"), kept for provenance. */
  resourceName: string;
}

interface CkanResource {
  name?: string;
  url?: string;
  format?: string;
}

/**
 * Derive the spring year from a resource name/filename. OSEP labels resources
 * inconsistently ("2023-2024", "2023-24", "2024", "2016"); the spring year is
 * the *second* year of a range, or the lone year otherwise.
 */
export function springYear(label: string, filename = ""): number | null {
  const text = `${label} ${filename}`;
  // A "2023-24" or "2023-2024" range -> the ending year (2024).
  const range = text.match(/(20\d\d)\s*[-/]\s*(\d{2,4})/);
  if (range) {
    const start = Number(range[1]);
    const endRaw = range[2]!;
    const end = endRaw.length === 2 ? Number(String(start).slice(0, 2) + endRaw) : Number(endRaw);
    return end;
  }
  // A lone four-digit year (older single-year files).
  const lone = text.match(/(20\d\d)/);
  return lone ? Number(lone[1]) : null;
}

async function ckanResources(packageId: string): Promise<CkanResource[]> {
  const res = await fetch(`${CKAN}?id=${packageId}`, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`CKAN package_show ${res.status} for ${packageId}`);
  const json = (await res.json()) as { result?: { resources?: CkanResource[] } };
  return json.result?.resources ?? [];
}

/**
 * Map a 618 collection's CKAN package to {@link CatalogEntry} per available year.
 * When two resources resolve to the same year, the later-listed one wins (OSEP
 * occasionally posts a corrected file with a "-1"/"-2" suffix).
 */
export async function resolveCatalog(packageId: string): Promise<CatalogEntry[]> {
  const resources = await ckanResources(packageId);
  const byYear = new Map<number, CatalogEntry>();
  for (const r of resources) {
    const url = r.url ?? "";
    if (!url.toLowerCase().endsWith(".csv")) continue;
    const filename = url.split("/").pop() ?? "";
    const year = springYear(r.name ?? "", filename);
    if (year == null) continue;
    byYear.set(year, { year, url, resourceName: r.name ?? filename });
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}
