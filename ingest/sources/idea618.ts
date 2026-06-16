/**
 * Fetcher for IDEA Section 618 state-level data (USED / OSEP):
 * Part B Child Count & Educational Environments.
 * https://www.ed.gov/data/idea-section-618-data
 *
 * This is the special-education core the CRDC flag can't provide: child counts
 * by federal DISABILITY CATEGORY (autism, specific learning disability, ...)
 * and by educational ENVIRONMENT (the Least Restrictive Environment settings).
 *
 * The data ships as annual CSVs on data.ed.gov. The host 403s the markdown
 * fetcher but serves a normal request with a browser User-Agent. Each row is
 * State Name x SEA Education Environment x SEA Disability Category, with age /
 * race / sex / EL count columns. We read the canonical school-age band
 * ("Ages 6-21") and its sex split, and normalize onto NormalizedRecord.
 */

import { parseCsv } from "../lib/csv.ts";
import type { DisabilityCategory, NormalizedRecord } from "../schema.ts";

/**
 * Known published files by school-year spring-year. The URLs are stable
 * data.ed.gov resource links; add new years here as OSEP releases them.
 */
const FILES: Record<number, string> = {
  2025: "https://data.ed.gov/dataset/71ca7d0c-a161-4abe-9e2b-4e68ffb1061a/resource/fdc6eb2c-4a4e-44ef-8b3d-01e68671e47c/download/bchildcountandedenvironment2024-25.csv",
};

/** Latest year we have a file for. */
export const IDEA618_LATEST_YEAR = Math.max(...Object.keys(FILES).map(Number));

/** CSV "SEA Disability Category" label -> normalized category. */
const DISABILITY_LABELS: Record<string, DisabilityCategory> = {
  "All Disabilities": "all_students",
  Autism: "autism",
  "Deaf-blindness": "deaf_blindness",
  "Developmental delay": "developmental_delay",
  "Emotional disturbance": "emotional_disturbance",
  "Hearing impairment": "hearing_impairment",
  "Intellectual disability": "intellectual_disability",
  "Multiple disabilities": "multiple_disabilities",
  "Orthopedic impairment": "orthopedic_impairment",
  "Other health impairment": "other_health_impairment",
  "Specific learning disability": "specific_learning_disability",
  "Speech or language impairment": "speech_language_impairment",
  "Traumatic brain injury": "traumatic_brain_injury",
  "Visual impairment": "visual_impairment",
};

/** Parse one count cell. Returns value (null if missing) + whether suppressed. */
function parseCount(raw: string | undefined): { value: number | null; suppressed: boolean } {
  const s = (raw ?? "").trim();
  // OSEP suppression markers: 'x' small cell, '*' data-quality. '-' = not available.
  if (s === "x" || s === "*") return { value: null, suppressed: true };
  if (s === "" || s === "-") return { value: null, suppressed: false };
  const n = Number(s.replace(/,/g, ""));
  return Number.isNaN(n) ? { value: null, suppressed: false } : { value: n, suppressed: false };
}

async function downloadCsv(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    },
  });
  if (!res.ok) throw new Error(`IDEA 618 download ${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

/**
 * Fetch and normalize IDEA 618 child count for one state. `year` selects the
 * file (falls back to the latest available); `stateName` is the full name as it
 * appears in the CSV (e.g. "California").
 */
export async function fetchIdea618(opts: {
  year: number;
  fips: string;
  state: string;
  stateName: string;
}): Promise<{ year: number; records: NormalizedRecord[] }> {
  const year = FILES[opts.year] ? opts.year : IDEA618_LATEST_YEAR;
  const url = FILES[year]!;
  const rows = parseCsv(await downloadCsv(url));

  // Find the real header row (preamble metadata precedes it).
  const headerIdx = rows.findIndex((r) => r[0]?.trim() === "Year" && r[1]?.trim() === "State Name");
  if (headerIdx === -1) throw new Error("IDEA 618: could not locate header row");
  const header = rows[headerIdx]!.map((h) => h.trim());

  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i === -1) throw new Error(`IDEA 618: missing column "${name}"`);
    return i;
  };
  const ENV = col("SEA Education Environment");
  const DIS = col("SEA Disability Category");
  const AGES_6_21 = col("Ages 6-21");
  const FEMALE = col("Female - School Age");
  const MALE = col("Male - School Age");

  const records: NormalizedRecord[] = [];
  for (const row of rows.slice(headerIdx + 1)) {
    if (row[1]?.trim() !== opts.stateName) continue;

    const disability = DISABILITY_LABELS[row[DIS]?.trim() ?? ""];
    if (!disability) continue; // skip categories we don't model
    const environment = row[ENV]?.trim() || undefined;

    const base = {
      stateFips: opts.fips,
      state: opts.state,
      year,
      source: "idea-618" as const,
      dataset: "idea618-child-count",
      metric: "child_count",
      geoLevel: "state" as const,
      disability,
      environment,
    };

    const total = parseCount(row[AGES_6_21]);
    records.push({ ...base, sex: "total", value: total.value, suppressed: total.suppressed });

    const female = parseCount(row[FEMALE]);
    records.push({ ...base, sex: "female", value: female.value, suppressed: female.suppressed });

    const male = parseCount(row[MALE]);
    records.push({ ...base, sex: "male", value: male.value, suppressed: male.suppressed });
  }

  return { year, records };
}
