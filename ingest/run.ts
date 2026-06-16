/**
 * Ingest CLI.
 *
 *   node ingest/run.ts --state CA --year 2017 [--raw]
 *
 * Pulls every configured source for a state-year, normalizes to the shared
 * schema, and writes web-ready aggregates to data/<state>/<year>/. With --raw
 * it also dumps the full school-level normalized records under data/raw/.
 *
 * "Add a state" is just a new --state value; nothing is hardcoded to one state.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveState, type NormalizedRecord } from "./schema.ts";
import { URBAN_DATASETS, fetchUrbanDataset } from "./sources/urban.ts";
import { fetchIdea618 } from "./sources/idea618.ts";
import { fetchStateEnrollment } from "./sources/ccd.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a?.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

/**
 * Roll school-level records up to a state-level aggregate per
 * (dataset, metric, disability, sex). Suppressed/withheld school values are
 * excluded from the sum but counted, so the UI can disclose how much is hidden
 * — a real and important caveat for public-facing federal data.
 */
interface Aggregate {
  source: string;
  dataset: string;
  year: number;
  metric: string;
  disability: string;
  environment: string | null;
  sex: string;
  value: number;
  /** Underlying rows summed (schools for CRDC, already-state-level for 618). */
  unitsCounted: number;
  /** Rows withheld for privacy — disclose, don't hide. */
  unitsSuppressed: number;
}

function aggregateToState(records: NormalizedRecord[]): Aggregate[] {
  const byKey = new Map<string, Aggregate>();
  for (const r of records) {
    const env = r.environment ?? null;
    const key = `${r.source}|${r.dataset}|${r.year}|${r.metric}|${r.disability}|${env}|${r.sex}`;
    let agg = byKey.get(key);
    if (!agg) {
      agg = {
        source: r.source,
        dataset: r.dataset,
        year: r.year,
        metric: r.metric,
        disability: r.disability ?? "unknown",
        environment: env,
        sex: r.sex ?? "total",
        value: 0,
        unitsCounted: 0,
        unitsSuppressed: 0,
      };
      byKey.set(key, agg);
    }
    if (r.suppressed) agg.unitsSuppressed++;
    else if (r.value !== null) {
      agg.value += r.value;
      agg.unitsCounted++;
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      a.dataset.localeCompare(b.dataset) ||
      a.disability.localeCompare(b.disability) ||
      (a.environment ?? "").localeCompare(b.environment ?? "") ||
      a.sex.localeCompare(b.sex),
  );
}

async function writeJson(path: string, data: unknown) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2) + "\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.state || !args.year) {
    console.error("Usage: node ingest/run.ts --state <CA|06|California> --year <2017> [--raw]");
    process.exit(1);
  }
  const { usps, fips, name } = resolveState(String(args.state));
  const year = Number(args.year);
  const includeRaw = Boolean(args.raw);

  console.log(`Ingesting ${name} (${usps}, FIPS ${fips}) for ${year}\n`);

  const allRecords: NormalizedRecord[] = [];
  const sources: { id: string; year: number }[] = [];

  for (const dataset of URBAN_DATASETS) {
    process.stdout.write(`  urban-crdc/${dataset.id} (${year}) … `);
    try {
      const records = await fetchUrbanDataset(dataset, { year, fips, state: usps });
      allRecords.push(...records);
      console.log(`${records.length} records`);
    } catch (err) {
      console.log(`SKIPPED (${(err as Error).message})`);
    }
  }
  if (allRecords.length) sources.push({ id: "urban-crdc", year });

  process.stdout.write(`  idea-618/child-count … `);
  try {
    const { year: ideaYear, records } = await fetchIdea618({ year, fips, state: usps, stateName: name });
    allRecords.push(...records);
    sources.push({ id: "idea-618", year: ideaYear });
    console.log(`${records.length} records (${ideaYear})`);
  } catch (err) {
    console.log(`SKIPPED (${(err as Error).message})`);
  }

  if (allRecords.length === 0) {
    console.error("\nNo records fetched — nothing written.");
    process.exit(1);
  }

  const aggregates = aggregateToState(allRecords);

  // ---- Denominators: CCD total enrollment per source-year, for rates. ----
  const denominators: {
    source: string;
    requestedYear: number;
    year: number;
    metric: string;
    value: number;
  }[] = [];
  for (const sourceYear of [...new Set(sources.map((s) => s.year))]) {
    process.stdout.write(`  ccd-enrollment (${sourceYear}) … `);
    try {
      const { year: actualYear, value } = await fetchStateEnrollment(sourceYear, fips);
      denominators.push({
        source: "ccd-enrollment",
        requestedYear: sourceYear,
        year: actualYear,
        metric: "total_enrollment",
        value,
      });
      console.log(`${value.toLocaleString()}${actualYear !== sourceYear ? ` (using ${actualYear})` : ""}`);
    } catch (err) {
      console.log(`SKIPPED (${(err as Error).message})`);
    }
  }

  // ---- Headline rate: special-education identification rate. ----
  // IDEA 618 child count (all students, ages 6-21) / CCD total enrollment.
  const rates: { metric: string; numerator: number; denominator: number; rate: number; note: string }[] = [];
  const ideaSource = sources.find((s) => s.id === "idea-618");
  const ideaTotal = aggregates.find(
    (a) => a.source === "idea-618" && a.disability === "all_students" && a.environment === "Total, School Age" && a.sex === "total",
  );
  const ccdForIdea = denominators.find((d) => d.requestedYear === ideaSource?.year);
  if (ideaTotal && ccdForIdea && ccdForIdea.value > 0) {
    rates.push({
      metric: "special_ed_identification_rate",
      numerator: ideaTotal.value,
      denominator: ccdForIdea.value,
      rate: ideaTotal.value / ccdForIdea.value,
      note: `IDEA Part B child count ages 6-21 (${ideaSource!.year}) / CCD total enrollment (${ccdForIdea.year}).`,
    });
  }

  const outDir = join(ROOT, "data", usps.toLowerCase(), String(year));

  await writeJson(join(outDir, "state-summary.json"), {
    state: usps,
    stateName: name,
    stateFips: fips,
    year,
    generatedAt: new Date().toISOString(),
    sources,
    recordCount: allRecords.length,
    denominators,
    rates,
    aggregates,
  });

  if (includeRaw) {
    await writeJson(join(ROOT, "data", "raw", usps.toLowerCase(), `${year}.json`), allRecords);
  }

  console.log(`\nWrote ${aggregates.length} aggregates -> data/${usps.toLowerCase()}/${year}/state-summary.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
