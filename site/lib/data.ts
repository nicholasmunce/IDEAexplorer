/**
 * Build-time data access. Reads the committed IDEA 618 manifest + derived
 * profiles from data/618/. Runs only on the server during static export, so
 * plain fs is fine — nothing here ships to the client.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Manifest, Profile, Series } from "./types";

// During `next build`/`next dev`, cwd is the site/ directory; data lives one up.
const DATA_DIR = process.env.IDEA_DATA_DIR || join(process.cwd(), "..", "data", "618");

function readJson<T>(...segments: string[]): T {
  return JSON.parse(readFileSync(join(DATA_DIR, ...segments), "utf8")) as T;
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
