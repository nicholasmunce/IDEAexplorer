/**
 * IDEA Section 618 ingest (the expanded pipeline).
 *
 *   node ingest/run618.ts [--from 2019] [--to 2024] [--collections id,id]
 *                        [--skip-enrollment] [--derive-only]
 *
 * `--derive-only` rebuilds the derived layer from the facts already on disk —
 * the fast path when metric definitions or profile shapes change, which happens
 * far more often than the annual federal releases do.
 *
 * For every modeled 618 Part B collection it resolves the per-year file URLs
 * from CKAN, downloads each national file once, parses all states, and writes a
 * partitioned, normalized FACT layer. It then pulls CCD enrollment as the
 * denominator that makes counts comparable between states, and derives both the
 * per-jurisdiction profiles and the cross-jurisdiction comparison cube:
 *
 *   data/618/manifest.json                          catalog + provenance
 *   data/618/facts/<collection>/<year>.json         normalized records (all states)
 *   data/618/facts/enrollment/<year>.json           CCD enrollment denominators
 *   data/618/derived/national.json                  national rollup profile
 *   data/618/derived/states/<fips>.json             per-state profile the web reads
 *   data/618/derived/series.json                    metric × jurisdiction × year cube
 *
 * Facts are the source of truth (tidy NormalizedRecords); derived profiles are
 * precomputed views so the static web app does no heavy joins at request time.
 */

import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveCatalog, type CatalogEntry } from "./lib/catalog.ts";
import { downloadCsvRows } from "./lib/idea618.ts";
import { COLLECTIONS, COLLECTIONS_BY_ID, type Idea618Collection } from "./sources/idea618/index.ts";
import { fetchEnrollmentRecords } from "./sources/ccd.ts";
import { ALL_STATE_FIPS, NATIONAL, STATES, type NormalizedRecord } from "./schema.ts";
import { buildProfile, type Profile } from "./derive/profile.ts";
import { buildSeries } from "./derive/series.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "618");
const DEFAULT_FROM = 2019;

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a?.startsWith("--")) {
      const next = argv[i + 1];
      args[a.slice(2)] = next && !next.startsWith("--") ? (i++, next) : "true";
    }
  }
  return args;
}

async function writeJson(path: string, data: unknown, pretty = false) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, pretty ? 2 : 0) + "\n");
}

/** Sum a collection-year's state records into national ("US") records. */
function rollUpNational(records: NormalizedRecord[]): NormalizedRecord[] {
  const stateSet = new Set(ALL_STATE_FIPS);
  const byKey = new Map<string, NormalizedRecord>();
  for (const r of records) {
    if (!stateSet.has(r.stateFips)) continue;
    const key = `${r.dataset}|${r.metric}|${r.disability ?? ""}|${r.environment ?? ""}|${r.sex ?? ""}|${r.subgroup ?? ""}|${r.race ?? ""}`;
    let agg = byKey.get(key);
    if (!agg) {
      agg = { ...r, stateFips: NATIONAL.fips, state: NATIONAL.usps, value: 0, suppressed: false };
      byKey.set(key, agg);
    }
    if (r.value != null) agg.value = (agg.value ?? 0) + r.value;
  }
  return [...byKey.values()];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const from = args.from ? Number(args.from) : DEFAULT_FROM;
  const to = args.to ? Number(args.to) : Infinity;
  const only = args.collections ? new Set(args.collections.split(",")) : null;
  const collections = COLLECTIONS.filter((c) => !only || only.has(c.id));

  console.log(`IDEA 618 ingest · years ${from}..${to === Infinity ? "latest" : to}\n`);

  // All facts kept in memory for the derive step; also written to disk per file.
  const allRecords: NormalizedRecord[] = [];
  const catalogOut: Record<string, { years: number[]; entries: CatalogEntry[] }> = {};
  const collectionYears: Record<string, number[]> = {};

  // Rebuild the derived layer from the facts already on disk. Metric definitions
  // and profile shapes change far more often than the federal files do, and
  // re-downloading 31 CSVs to reword a label is a waste of everyone's time.
  const deriveOnly = Boolean(args["derive-only"]);
  if (deriveOnly) {
    console.log("▸ derive-only: reusing the facts on disk, no downloads\n");
    for (const dir of await readdir(join(OUT, "facts"), { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const years: number[] = [];
      for (const file of await readdir(join(OUT, "facts", dir.name))) {
        if (!file.endsWith(".json")) continue;
        const records = JSON.parse(await readFile(join(OUT, "facts", dir.name, file), "utf8")) as NormalizedRecord[];
        allRecords.push(...records);
        years.push(Number(file.replace(/\.json$/, "")));
      }
      if (dir.name !== "enrollment") collectionYears[dir.name] = years.sort((a, b) => a - b);
    }
    console.log(`    ${allRecords.length} records from ${Object.keys(collectionYears).length} collections`);
  }

  for (const collection of deriveOnly ? [] : collections) {
    process.stdout.write(`▸ ${collection.id}: resolving catalog … `);
    let catalog: CatalogEntry[];
    try {
      catalog = await resolveCatalog(collection.packageId);
    } catch (err) {
      console.log(`FAILED (${(err as Error).message})`);
      continue;
    }
    const wanted = catalog.filter((e) => e.year >= from && e.year <= to);
    console.log(`${catalog.length} years, ingesting ${wanted.length}`);
    catalogOut[collection.id] = { years: wanted.map((e) => e.year), entries: catalog };

    const years: number[] = [];
    for (const entry of wanted) {
      process.stdout.write(`    ${entry.year} … `);
      try {
        const rows = await downloadCsvRows(entry.url);
        const stateRecords = collection.parse(rows, entry.year);
        const national = rollUpNational(stateRecords);
        const records = [...stateRecords, ...national];
        await writeJson(join(OUT, "facts", collection.id, `${entry.year}.json`), records);
        allRecords.push(...records);
        years.push(entry.year);
        console.log(`${stateRecords.length} state + ${national.length} national records`);
      } catch (err) {
        console.log(`SKIPPED (${(err as Error).message})`);
      }
    }
    collectionYears[collection.id] = years;
  }

  if (allRecords.length === 0) {
    console.error("\nNo records ingested — nothing written.");
    process.exit(1);
  }

  // ---- CCD enrollment (the denominator that makes rates comparable) ----
  const enrollmentYears: { ideaYear: number; ccdYear: number }[] = [];
  if (deriveOnly) {
    // Already loaded from facts/enrollment/ above.
  } else if (args["skip-enrollment"]) {
    console.log("\n▸ enrollment: skipped (--skip-enrollment)");
  } else {
    const ideaYears = [...new Set(allRecords.map((r) => r.year))].sort((a, b) => a - b);
    process.stdout.write(`\n▸ enrollment: CCD for ${ideaYears.length} years … `);
    try {
      const fetched = await fetchEnrollmentRecords(ideaYears);
      for (const { ideaYear, ccdYear, records } of fetched) {
        const national = rollUpNational(records);
        const all = [...records, ...national];
        await writeJson(join(OUT, "facts", "enrollment", `${ideaYear}.json`), all);
        allRecords.push(...all);
        enrollmentYears.push({ ideaYear, ccdYear });
      }
      const lagging = enrollmentYears.filter((y) => y.ccdYear !== y.ideaYear - 1);
      console.log(
        `${fetched.length} years${lagging.length ? ` (${lagging.map((y) => `${y.ideaYear}←CCD ${y.ccdYear}`).join(", ")} lag)` : ""}`,
      );
    } catch (err) {
      // Not fatal: profiles still build, identification rates are simply null.
      console.log(`FAILED (${(err as Error).message}) — rates will be unavailable`);
    }
  }

  // ---- Derived profiles (per state + national) ----
  process.stdout.write(`\nBuilding derived profiles … `);
  const byFips = new Map<string, NormalizedRecord[]>();
  for (const r of allRecords) {
    const arr = byFips.get(r.stateFips) ?? [];
    arr.push(r);
    byFips.set(r.stateFips, arr);
  }

  const statesPresent: { fips: string; usps: string; name: string }[] = [];
  const profiles: Profile[] = [];
  for (const [usps, meta] of Object.entries(STATES)) {
    const recs = byFips.get(meta.fips);
    if (!recs) continue;
    statesPresent.push({ fips: meta.fips, usps, name: meta.name });
    const profile = buildProfile({ fips: meta.fips, usps, name: meta.name }, recs);
    profiles.push(profile);
    await writeJson(join(OUT, "derived", "states", `${meta.fips}.json`), profile);
  }
  const nationalProfile = buildProfile(NATIONAL, byFips.get(NATIONAL.fips) ?? []);
  profiles.push(nationalProfile);
  await writeJson(join(OUT, "derived", "national.json"), nationalProfile);
  console.log(`${statesPresent.length} states + national`);

  // ---- Comparison cube (every jurisdiction × metric × year, one payload) ----
  process.stdout.write(`Building comparison series … `);
  const series = buildSeries(profiles);
  const seriesPath = join(OUT, "derived", "series.json");
  await writeJson(seriesPath, series);
  const kb = ((await stat(seriesPath)).size / 1024).toFixed(0);
  console.log(`${series.metrics.length} metrics × ${series.jurisdictions.length} jurisdictions × ${series.years.length} years (${kb} KB)`);

  // ---- Manifest ----
  // Derive-only runs never resolved the CKAN catalog or the enrollment vintages,
  // so rewriting the manifest from them would replace real provenance with blanks.
  if (deriveOnly) {
    console.log(`\nRebuilt derived layer from ${allRecords.length} facts on disk (manifest left untouched).`);
    return;
  }

  await writeJson(
    join(OUT, "manifest.json"),
    {
      generatedAt: new Date().toISOString(),
      source: "IDEA Section 618 (U.S. Dept. of Education / OSEP), via data.ed.gov",
      yearsRequested: { from, to: to === Infinity ? null : to },
      collections: collections
        .filter((c) => collectionYears[c.id]?.length)
        .map((c: Idea618Collection) => ({
          id: c.id,
          label: c.label,
          about: c.about,
          years: collectionYears[c.id],
          packageId: c.packageId,
        })),
      states: statesPresent.sort((a, b) => a.name.localeCompare(b.name)),
      national: { fips: NATIONAL.fips, name: NATIONAL.name },
      // Which CCD vintage backs each IDEA year's rates. CCD publishes behind
      // IDEA, so the newest year can be normalized against an older enrollment
      // count — the UI discloses it rather than quietly comparing mismatched years.
      enrollment: {
        source: "NCES Common Core of Data (CCD) district enrollment, via the Urban Institute API",
        years: enrollmentYears,
      },
      catalog: catalogOut,
    },
    true,
  );

  console.log(`\nWrote ${allRecords.length} records -> data/618/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
