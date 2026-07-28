/**
 * Build the web-ready SPP/APR view from the parsed corpus.
 *
 *   node ingest/runsppaprderive.ts
 *
 * Reads every data/sppapr/<ffy>/<CODE>.json written by runsppapr.ts and writes
 * the two orthogonal slices the site reads directly:
 *
 *   data/sppapr/derived/index.json           entities, indicator catalog, determinations
 *   data/sppapr/derived/states/<CODE>.json   one entity × every indicator × every FFY
 *   data/sppapr/derived/indicators/<ID>.json one indicator × every entity × every FFY
 *
 * Pure recompute: it never touches the network, so it is cheap to re-run after
 * a parser change.
 */

import { readdir, readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { checkDirections, deriveSppApr, type EntityRef } from "./derive/sppapr.ts";
import type { SppAprReport } from "./sources/sppapr.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const IN = join(ROOT, "data", "sppapr");
const OUT = join(IN, "derived");

interface Manifest {
  entities: { code: string; name: string; fips: string | null }[];
  coverage: Record<string, string[]>;
}

async function writeJson(path: string, data: unknown, pretty = false) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, pretty ? 2 : 0) + "\n");
}

async function main() {
  const manifest: Manifest = JSON.parse(await readFile(join(IN, "manifest.json"), "utf8"));

  const entities: EntityRef[] = manifest.entities.map((e) => ({
    code: e.code,
    name: e.name,
    fips: e.fips,
    isState: e.fips != null,
  }));

  // FFY directories actually on disk, so a partial corpus still derives.
  const ffys = (await readdir(IN, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && /^\d{4}$/.test(d.name))
    .map((d) => Number(d.name))
    .sort((a, b) => a - b);

  const reports = new Map<string, { ffy: number; report: SppAprReport }[]>();
  const all: SppAprReport[] = [];
  let files = 0;

  for (const ffy of ffys) {
    for (const entity of entities) {
      const path = join(IN, String(ffy), `${entity.code}.json`);
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch {
        continue; // Entity not ingested for this FFY.
      }
      const report = JSON.parse(text) as SppAprReport;
      const list = reports.get(entity.code) ?? [];
      list.push({ ffy, report });
      reports.set(entity.code, list);
      all.push(report);
      files++;
    }
  }

  if (!files) {
    console.error("No parsed reports found under data/sppapr/<ffy>/. Run ingest/runsppapr.ts first.");
    process.exit(1);
  }

  // Surface any indicator where our "higher is better" call contradicts the
  // comparators the states themselves printed.
  for (const d of checkDirections(all)) {
    console.warn(
      `WARNING indicator ${d.id} group "${d.group}": catalog says "${d.catalog} is better" but documents show ` +
        `${d.higher}× ">=" and ${d.lower}× "<=" (i.e. "${d.observed}"). Check the catalog in ingest/derive/sppapr.ts.`,
    );
  }

  const { index, states, indicators } = deriveSppApr({ entities, reports });

  // Rebuild from scratch so a removed indicator or entity doesn't linger.
  await rm(OUT, { recursive: true, force: true });
  await writeJson(join(OUT, "index.json"), index, true);
  for (const [code, file] of states) await writeJson(join(OUT, "states", `${code}.json`), file);
  for (const [id, file] of indicators) await writeJson(join(OUT, "indicators", `${id}.json`), file);

  const points = [...states.values()].reduce(
    (n, f) => n + f.series.reduce((m, s) => m + s.points.length, 0),
    0,
  );
  console.log(
    `Read ${files} reports · ${entities.length} entities · FFY ${ffys[0]}-${ffys[ffys.length - 1]}\n` +
      `Wrote data/sppapr/derived/ · ${states.size} state files · ${indicators.size} indicator files · ` +
      `${points.toLocaleString("en-US")} series points spanning FFY ${index.seriesFfys[0]}-${index.seriesFfys[index.seriesFfys.length - 1]}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
