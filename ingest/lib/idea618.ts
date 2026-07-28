/**
 * Shared helpers for the IDEA Section 618 collections. Every 618 file is an OSEP
 * CSV with a metadata preamble, a header row beginning "Year"/"School Year", and
 * one row per state plus one disaggregation axis. These utilities download and
 * parse the file, locate the header, read count cells (honoring OSEP suppression
 * markers), and normalize the demographic vocabularies the files share.
 */

import { parseCsv } from "./csv.ts";
import type { DisabilityCategory } from "../schema.ts";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";

/** Download a 618 CSV (browser UA — the host 403s default agents) and parse it. */
export async function downloadCsvRows(url: string): Promise<string[][]> {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`IDEA 618 download ${res.status} ${res.statusText} for ${url}`);
  return parseCsv(await res.text());
}

/** Index of the real header row (the metadata preamble precedes it). */
export function findHeaderIndex(rows: string[][]): number {
  return rows.findIndex((r) => /^(school\s+)?year$/i.test((r[0] ?? "").trim()));
}

/** Collapse internal whitespace/newlines so multi-line CSV headers match cleanly. */
export function cleanHeader(rows: string[][], headerIdx: number): string[] {
  return rows[headerIdx]!.map((h) => h.replace(/\s+/g, " ").trim());
}

/**
 * Build a column resolver over a cleaned header. `col` is exact-match (throws if
 * absent); `find` is a case-insensitive substring match returning -1 if absent.
 */
export function columns(header: string[]) {
  const norm = header.map((h) => h.toLowerCase());
  return {
    col(name: string): number {
      const i = header.indexOf(name);
      if (i === -1) throw new Error(`IDEA 618: missing column "${name}"`);
      return i;
    },
    find(substr: string): number {
      return norm.findIndex((h) => h.includes(substr.toLowerCase()));
    },
  };
}

/** Parse one OSEP count cell -> value (null if missing) + whether suppressed. */
export function parseCount(raw: string | undefined): { value: number | null; suppressed: boolean } {
  const s = (raw ?? "").trim();
  // OSEP markers: 'x' small cell, '*' data-quality -> suppressed. '-'/'' -> not available.
  if (s === "x" || s === "*") return { value: null, suppressed: true };
  if (s === "" || s === "-") return { value: null, suppressed: false };
  const n = Number(s.replace(/,/g, ""));
  return Number.isNaN(n) ? { value: null, suppressed: false } : { value: n, suppressed: false };
}

/** OSEP disability-category label -> normalized {@link DisabilityCategory}. */
export const DISABILITY_LABELS: Record<string, DisabilityCategory> = {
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

/**
 * Educational-environment (LRE) label -> one stable vocabulary.
 *
 * The 2018-19 child-count file suffixes school-age settings "Age 6-21" where
 * every later vintage says "School Age". Left raw, the derive step's
 * "Total, School Age" lookup misses 2019 entirely and the total-served trend
 * silently starts a year late — so normalize at parse time, keeping the facts
 * self-consistent across vintages.
 */
export function canonicalEnvironment(raw: string | undefined): string | undefined {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return undefined;
  return s.replace(/,\s*Age 6-21$/i, ", School Age");
}

/** OSEP race/ethnicity label -> normalized slug. */
export const RACE_LABELS: Record<string, string> = {
  "Hispanic/Latino": "hispanic",
  "American Indian or Alaska Native": "american_indian_alaska_native",
  Asian: "asian",
  "Black or African American": "black",
  "Native Hawaiian or Other Pacific Islander": "native_hawaiian_pacific_islander",
  White: "white",
  "Two or more races": "two_or_more",
};

export type Axis =
  | { kind: "disability"; disability: DisabilityCategory }
  | { kind: "race"; race: string }
  | { kind: "sex"; sex: "male" | "female" }
  | { kind: "el"; el: "english_learner" | "non_english_learner" }
  | { kind: "other"; label: string };

/**
 * Several 618 files (notably Discipline) stack every disaggregation onto one
 * "category" column — disability categories, races, sexes, and EL status all
 * appear as sibling rows. Classify a label onto the dimension it belongs to so
 * each normalized record carries exactly one disaggregation axis.
 */
export function classifyCategory(label: string): Axis {
  const s = label.trim();
  if (DISABILITY_LABELS[s]) return { kind: "disability", disability: DISABILITY_LABELS[s]! };
  if (RACE_LABELS[s]) return { kind: "race", race: RACE_LABELS[s]! };
  if (/^male$/i.test(s)) return { kind: "sex", sex: "male" };
  if (/^female$/i.test(s)) return { kind: "sex", sex: "female" };
  if (/^english learner/i.test(s)) return { kind: "el", el: "english_learner" };
  if (/^non[- ]?english learner/i.test(s)) return { kind: "el", el: "non_english_learner" };
  return { kind: "other", label: s };
}
