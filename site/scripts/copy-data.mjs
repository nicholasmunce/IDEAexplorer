/**
 * Stage the comparison cube into public/ so the browser can fetch it.
 *
 * The per-jurisdiction profiles are read at build time and rendered into HTML,
 * but comparison needs every jurisdiction at once and the reader picks which
 * ones after the page has loaded. On a static export with no API, that means
 * shipping the cube as a plain asset and fetching it client-side.
 *
 * Runs from predev/prebuild so a fresh clone never serves a stale or missing file.
 */
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = process.env.IDEA_DATA_DIR || join(SITE, "..", "data", "618");

const src = join(DATA_DIR, "derived", "series.json");
const dest = join(SITE, "public", "data", "series.json");

try {
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(src, dest);
  console.log(`copy-data: ${src} -> public/data/series.json`);
} catch (err) {
  console.error(`copy-data: could not stage ${src}\n  ${err.message}`);
  console.error("  Run the ingest first:  npm run ingest:618 -- --from 2019");
  process.exit(1);
}
