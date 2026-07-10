/**
 * SPP/APR ingest: every state's Part B State Performance Plan / Annual
 * Performance Report, parsed from OSEP's published documents.
 *
 *   node ingest/runsppapr.ts [--ffy 2023 | --from 2019 --to 2023]
 *                            [--states SC,CA] [--file report.docx --state SC]
 *
 * OSEP publishes every entity's EMAPS-generated SPP/APR at
 * https://sites.ed.gov/idea/spp-apr-letters with predictable file names, so
 * ingest is: download the .docx once per (entity, FFY) into data/raw/sppapr/
 * (gitignored), parse, and write:
 *
 *   data/sppapr/<ffy>/<CODE>.json    parsed SppAprReport per entity
 *   data/sppapr/manifest.json        entities × FFYs actually ingested
 *
 * --file parses a locally saved .docx instead (for state-posted reports that
 * are not on the federal page yet, e.g. the FFY just determined).
 */

import { readFile, mkdir, writeFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { docxBlocks } from "./lib/docx.ts";
import { parseSppApr, type SppAprReport } from "./sources/sppapr.ts";
import { STATES } from "./schema.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "sppapr");
const RAW = join(ROOT, "data", "raw", "sppapr");
const FILES_BASE = "https://sites.ed.gov/idea/files";
const DEFAULT_FFY = 2023;

/**
 * Every entity that submits a Part B SPP/APR: 50 states + DC, the territories,
 * the freely associated states, and the Bureau of Indian Education. Codes are
 * the ones OSEP uses in its published file names.
 */
const EXTRA_ENTITIES: Record<string, string> = {
  AS: "American Samoa",
  BIE: "Bureau of Indian Education",
  FM: "Federated States of Micronesia",
  GU: "Guam",
  MH: "Marshall Islands",
  MP: "Northern Mariana Islands",
  PR: "Puerto Rico",
  PW: "Palau",
  VI: "Virgin Islands",
};
const ENTITIES: { code: string; name: string; fips: string | null }[] = [
  ...Object.entries(STATES).map(([usps, v]) => ({ code: usps, name: v.name, fips: v.fips })),
  ...Object.entries(EXTRA_ENTITIES).map(([code, name]) => ({ code, name, fips: null })),
].sort((a, b) => a.code.localeCompare(b.code));

/** Published file-name patterns by vintage (observed on the letters page). */
function urlCandidates(code: string, ffy: number): string[] {
  const yy = String(ffy).slice(2);
  const names =
    ffy >= 2022
      ? [`${code}-B-SPP-APR-FFY${yy}.docx`]
      : ffy >= 2020
        ? [`${code}-B-SPP-FFY${yy}.docx`, `${code}-B-SPP-APR-FFY${yy}.docx`]
        : [`${code}-B-SPPAPR-FFY${yy}.docx`, `${code}-B-SPP-APR-FFY${yy}.docx`];
  return names.map((n) => `${FILES_BASE}/${n}`);
}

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

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Download (or reuse cached) .docx for one entity-FFY. Returns null when OSEP has no file. */
async function fetchDocx(code: string, ffy: number): Promise<{ buf: Buffer; url: string } | null> {
  const cache = join(RAW, `${ffy}`, `${code}.docx`);
  const urls = urlCandidates(code, ffy);
  if (await exists(cache)) return { buf: await readFile(cache), url: urls[0]! };
  for (const url of urls) {
    const res = await fetch(url);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await mkdir(dirname(cache), { recursive: true });
    await writeFile(cache, buf);
    return { buf, url };
  }
  return null;
}

function summarize(report: SppAprReport): string {
  const det = report.determination;
  const measures = report.indicators.reduce((n, i) => n + i.measures.length, 0);
  return `${report.indicators.length} indicators, ${measures} measures${det?.determination ? `, ${det.determination}` : ""}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  // ---- Single-file mode (state-posted .docx not yet on the federal page) ----
  if (args.file) {
    if (!args.state) throw new Error("--file requires --state <CODE>");
    const buf = await readFile(args.file);
    const report = parseSppApr(docxBlocks(buf), args.ffy ? Number(args.ffy) : undefined);
    const out = join(OUT, `${report.ffy}`, `${args.state.toUpperCase()}.json`);
    await writeJson(out, { ...report, source: { url: null, file: args.file, fetchedAt: new Date().toISOString() } });
    console.log(`${args.state.toUpperCase()} FFY ${report.ffy}: ${summarize(report)} -> ${out}`);
    return;
  }

  const from = args.from ? Number(args.from) : args.ffy ? Number(args.ffy) : DEFAULT_FFY;
  const to = args.to ? Number(args.to) : args.ffy ? Number(args.ffy) : from;
  const only = args.states ? new Set(args.states.toUpperCase().split(",")) : null;
  const entities = ENTITIES.filter((e) => !only || only.has(e.code));

  console.log(`SPP/APR ingest · Part B · FFY ${from}..${to} · ${entities.length} entities\n`);

  const ingested: Record<number, string[]> = {};
  const failures: string[] = [];
  for (let ffy = from; ffy <= to; ffy++) {
    ingested[ffy] = [];
    for (const entity of entities) {
      process.stdout.write(`  ${ffy} ${entity.code.padEnd(4)}… `);
      try {
        const fetched = await fetchDocx(entity.code, ffy);
        if (!fetched) {
          console.log("not published");
          continue;
        }
        const report = parseSppApr(docxBlocks(fetched.buf), ffy);
        await writeJson(join(OUT, `${ffy}`, `${entity.code}.json`), {
          ...report,
          state: entity.code,
          stateFips: entity.fips,
          source: { url: fetched.url, fetchedAt: new Date().toISOString() },
        });
        ingested[ffy].push(entity.code);
        console.log(summarize(report));
      } catch (err) {
        failures.push(`${ffy} ${entity.code}: ${(err as Error).message}`);
        console.log(`FAILED (${(err as Error).message})`);
      }
    }
  }

  const years = Object.entries(ingested).filter(([, codes]) => codes.length);
  if (!years.length) {
    console.error("\nNothing ingested.");
    process.exit(1);
  }

  // Merge into any existing manifest so partial runs (one state, one year)
  // don't erase coverage recorded by earlier runs.
  const manifestPath = join(OUT, "manifest.json");
  let prior: { coverage?: Record<string, string[]> } = {};
  if (await exists(manifestPath)) prior = JSON.parse(await readFile(manifestPath, "utf8"));
  const coverage: Record<string, string[]> = { ...(prior.coverage ?? {}) };
  for (const [ffy, codes] of years) {
    coverage[ffy] = [...new Set([...(coverage[ffy] ?? []), ...codes])].sort();
  }
  await writeJson(
    manifestPath,
    {
      generatedAt: new Date().toISOString(),
      source: "OSEP SPP/APR and State Determination Letters (sites.ed.gov/idea/spp-apr-letters)",
      part: "B",
      entities: ENTITIES,
      coverage,
    },
    true,
  );

  console.log(`\nWrote data/sppapr/ · ${years.map(([y, c]) => `FFY ${y}: ${c.length}`).join(" · ")}`);
  if (failures.length) {
    console.log(`\n${failures.length} failures:\n  ${failures.join("\n  ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
