/**
 * Build-time data access. Reads the committed IDEA 618 manifest + derived
 * profiles from data/618/, and the derived SPP/APR view from data/sppapr/.
 * Runs only on the server during static export, so plain fs is fine — nothing
 * here ships to the client except the values a page actually renders.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Manifest, Profile, Series } from "./types";
import type { IndicatorFile, SppIndexFile, StateFile } from "./spp-types";

// During `next build`/`next dev`, cwd is the site/ directory; data lives one up.
const ROOT_DIR = process.env.IDEA_DATA_ROOT || join(process.cwd(), "..", "data");
const DATA_DIR = process.env.IDEA_DATA_DIR || join(ROOT_DIR, "618");
const SPP_DIR = process.env.IDEA_SPP_DIR || join(ROOT_DIR, "sppapr", "derived");

function readJson<T>(...segments: string[]): T {
  return JSON.parse(readFileSync(join(DATA_DIR, ...segments), "utf8")) as T;
}

function readSppJson<T>(...segments: string[]): T {
  return JSON.parse(readFileSync(join(SPP_DIR, ...segments), "utf8")) as T;
}

export function getManifest(): Manifest {
  return readJson<Manifest>("manifest.json");
}

export function getNationalProfile(): Profile {
  return readJson<Profile>("derived", "national.json");
}

export function getStateProfile(fips: string): Profile {
  return readJson<Profile>("derived", "states", `${fips}.json`);
}

/** Profiles for every state present in the manifest (for landing-page summaries). */
export function getAllStateProfiles(): Profile[] {
  return getManifest().states.map((s) => getStateProfile(s.fips));
}

/**
 * The comparison cube. Read here only to copy it into public/ at build time —
 * the browser fetches it rather than receiving it inlined, since 85 KB duplicated
 * into all 52 prerendered pages would dwarf the pages themselves.
 */
export function getSeries(): Series {
  return readJson<Series>("derived", "series.json");
}

// ---------------------------------------------------------------------------
// SPP/APR — State Performance Plan / Annual Performance Report
// ---------------------------------------------------------------------------

/** Entities, indicator catalog, and every determination. Small; safe to embed. */
export function getSppIndex(): SppIndexFile {
  return readSppJson<SppIndexFile>("index.json");
}

/** One jurisdiction: every indicator × every FFY. Powers the within-state views. */
export function getSppState(code: string): StateFile {
  return readSppJson<StateFile>("states", `${code}.json`);
}

/** One indicator: every jurisdiction × every FFY. Powers the cross-state views. */
export function getSppIndicator(id: string): IndicatorFile {
  return readSppJson<IndicatorFile>("indicators", `${id}.json`);
}
