/**
 * IDEA Section 618 ingest (the expanded pipeline).
 *
 *   node ingest/run618.ts [--from 2019] [--to 2024] [--collections id,id]
 *
 * For every modeled 618 Part B collection it resolves the per-year file URLs
 * from CKAN, downloads each national file once, parses all states, and writes a
 * partitioned, normalized FACT layer:
 *
 *   data/618/manifest.json                          catalog + provenance
 *   data/618/facts/<collection>/<year>.json         normalized records (all states)
 *   data/618/derived/national.json                  national rollup profile
 *   data/618/derived/states/<fips>.json             per-state profile the web reads
 *
 * Facts are the source of truth (tidy NormalizedRecords); derived profiles are
 * precomputed views so the static web app does no heavy joins at request time.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveCatalog, type CatalogEntry } from "./lib/catalog.ts";
import { downloadCsvRows } from "./lib/idea618.ts";
import { COLLECTIONS, COLLECTIONS_BY_ID, type Idea618Collection } from "./sources/idea618/index.ts";
import { ALL_STATE_FIPS, NATIONAL, STATES, type NormalizedRecord } from "./schema.ts";
import { buildProfile } from "./derive/profile.ts";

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

  for (const collection of collections) {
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

  // ---- Derived profiles (per state + national) ----
  process.stdout.write(`\nBuilding derived profiles … `);
  const byFips = new Map<string, NormalizedRecord[]>();
  for (const r of allRecords) {
    const arr = byFips.get(r.stateFips) ?? [];
    arr.push(r);
    byFips.set(r.stateFips, arr);
  }

  const statesPresent: { fips: string; usps: string; name: string }[] = [];
  for (const [usps, meta] of Object.entries(STATES)) {
    const recs = byFips.get(meta.fips);
    if (!recs) continue;
    statesPresent.push({ fips: meta.fips, usps, name: meta.name });
    await writeJson(join(OUT, "derived", "states", `${meta.fips}.json`), buildProfile({ fips: meta.fips, usps, name: meta.name }, recs));
  }
  const nationalRecs = byFips.get(NATIONAL.fips) ?? [];
  await writeJson(join(OUT, "derived", "national.json"), buildProfile(NATIONAL, nationalRecs));
  console.log(`${statesPresent.length} states + national`);

  // ---- Manifest ----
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
