/**
 * IDEA Section 618 collection parsers (state level, Part B).
 *
 * Each collection is an OSEP CSV with its own shape; a parser turns one file
 * (all states, one year) into shared {@link NormalizedRecord}s. The runner finds
 * the file URL per year via the CKAN catalog, downloads it, and calls `parse`.
 *
 * Modeled here: Child Count & Educational Environments, Exiting, Discipline,
 * Personnel, and Dispute Resolution. Assessment is intentionally deferred (its
 * wide, multi-line proficiency layout warrants its own parser).
 */

import {
  canonicalEnvironment,
  columns,
  cleanHeader,
  classifyCategory,
  DISABILITY_LABELS,
  findHeaderIndex,
  parseCount,
} from "../../lib/idea618.ts";
import { resolveStateByName, type NormalizedRecord } from "../../schema.ts";

export interface Idea618Collection {
  /** Stable id — used as the dataset id and the storage path segment. */
  id: string;
  /** CKAN package id on data.ed.gov. */
  packageId: string;
  /** Human label for the manifest. */
  label: string;
  /** One-line description of what the records measure. */
  about: string;
  /** Parse a downloaded file (all states, one year) into normalized records. */
  parse(rows: string[][], year: number): NormalizedRecord[];
}

const SOURCE = "idea-618" as const;

/** A reusable base record for a (state, year, dataset). */
function baseRecord(
  state: { usps: string; fips: string },
  year: number,
  dataset: string,
): Omit<NormalizedRecord, "metric" | "value" | "suppressed"> {
  return { stateFips: state.fips, state: state.usps, year, source: SOURCE, dataset, geoLevel: "state" };
}

/** lowercase_underscore slug for free-text categorical labels. */
function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// ---------------------------------------------------------------------------
// 1. Child Count & Educational Environments
// ---------------------------------------------------------------------------
const childCount: Idea618Collection = {
  id: "child-count-environments",
  packageId: "71ca7d0c-a161-4abe-9e2b-4e68ffb1061a",
  label: "Child Count & Educational Environments",
  about: "Students served under IDEA by disability category and educational setting (LRE), ages 6-21.",
  parse(rows, year) {
    const hi = findHeaderIndex(rows);
    if (hi === -1) throw new Error("child-count: no header row");
    const header = cleanHeader(rows, hi);
    const { col, find } = columns(header);
    const STATE = col("State Name");
    const ENV = col("SEA Education Environment");
    const DIS = col("SEA Disability Category");
    const AGES = col("Ages 6-21");
    // Sex columns aren't present in every vintage; emit the total regardless.
    const FEMALE = find("female - school age");
    const MALE = find("male - school age");

    const out: NormalizedRecord[] = [];
    for (const row of rows.slice(hi + 1)) {
      const state = resolveStateByName(row[STATE] ?? "");
      if (!state) continue;
      const disability = DISABILITY_LABELS[(row[DIS] ?? "").trim()];
      if (!disability) continue;
      const environment = canonicalEnvironment(row[ENV]);

      const total = parseCount(row[AGES]);
      if (total.value == null && !total.suppressed) continue; // skip non-school-age rows
      const base = { ...baseRecord(state, year, this.id), metric: "child_count", disability, environment };
      out.push({ ...base, sex: "total", ...total });
      if (FEMALE !== -1) out.push({ ...base, sex: "female", ...parseCount(row[FEMALE]) });
      if (MALE !== -1) out.push({ ...base, sex: "male", ...parseCount(row[MALE]) });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// 2. Exiting (how students leave special education)
// ---------------------------------------------------------------------------
const EXIT_REASONS: Record<string, string> = {
  "Graduated with regular high school diploma": "graduated_regular_diploma",
  "Graduated with an alternate diploma": "graduated_alternate_diploma",
  "Received a certificate": "received_certificate",
  "Dropped out": "dropped_out",
  "Reached maximum age": "reached_maximum_age",
  Died: "died",
  "Moved, known to be continuing": "moved_continuing",
  "Transferred to regular education": "transferred_to_regular_ed",
  "Total exiting special education": "total_exiting_sped",
  "Total exiting school": "total_exiting_school",
};

const exiting: Idea618Collection = {
  id: "exiting",
  packageId: "0ca544c4-acc3-4afe-a439-827ffe343747",
  label: "Exiting",
  about: "How students ages 14-21 leave special education: graduation, dropout, certificate, max age.",
  parse(rows, year) {
    const hi = findHeaderIndex(rows);
    if (hi === -1) throw new Error("exiting: no header row");
    const header = cleanHeader(rows, hi);
    const { col } = columns(header);
    const STATE = col("State");
    const EXIT = col("Exit Code");
    const DIS = col("Disability");
    const TOTAL = col("Age 14 to 21 total");
    const MALE = col("Male");
    const FEMALE = col("Female");

    const out: NormalizedRecord[] = [];
    for (const row of rows.slice(hi + 1)) {
      const state = resolveStateByName(row[STATE] ?? "");
      if (!state) continue;
      const disability = DISABILITY_LABELS[(row[DIS] ?? "").trim()];
      if (!disability) continue;
      const reason = EXIT_REASONS[(row[EXIT] ?? "").trim()];
      if (!reason) continue;

      const total = parseCount(row[TOTAL]);
      if (total.value == null && !total.suppressed) continue;
      const base = { ...baseRecord(state, year, this.id), metric: "exit_count", disability, subgroup: reason };
      out.push({ ...base, sex: "total", ...total });
      out.push({ ...base, sex: "male", ...parseCount(row[MALE]) });
      out.push({ ...base, sex: "female", ...parseCount(row[FEMALE]) });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// 3. Discipline (disciplinary removals)
// ---------------------------------------------------------------------------
/** Removal-type column label -> metric slug. */
const DISCIPLINE_METRICS: Record<string, string> = {
  "Total Disciplinary Removals": "disciplinary_removals_total",
  "Children Suspended Expelled 10 Days or Less OSS": "oss_10_days_or_less",
  "Children Suspended Expelled more than 10 Days OSS": "oss_more_than_10_days",
  "Children Suspended 10 Days or Less ISS": "iss_10_days_or_less",
  "Children Suspended more than 10 Days ISS": "iss_more_than_10_days",
  "Children Unilaterally Removed to an IAES": "unilateral_removal_to_iaes",
};

const discipline: Idea618Collection = {
  id: "discipline",
  packageId: "f6d89a58-41ad-4b4b-9a39-1d6c1b2a1256",
  label: "Discipline",
  about: "Disciplinary removals of children with disabilities: in/out-of-school suspensions and removals.",
  parse(rows, year) {
    const hi = findHeaderIndex(rows);
    if (hi === -1) throw new Error("discipline: no header row");
    const header = cleanHeader(rows, hi);
    const { col } = columns(header);
    const STATE = col("State Name");
    const CAT = col("SEA Category");
    const metricCols = Object.entries(DISCIPLINE_METRICS)
      .map(([label, metric]) => ({ idx: header.indexOf(label), metric }))
      .filter((m) => m.idx !== -1);

    const out: NormalizedRecord[] = [];
    for (const row of rows.slice(hi + 1)) {
      const state = resolveStateByName(row[STATE] ?? "");
      if (!state) continue;
      const axis = classifyCategory(row[CAT] ?? "");
      // Keep demographic axes; skip "Expulsions"/other rows for the removal metrics.
      const dims: Partial<NormalizedRecord> =
        axis.kind === "disability"
          ? { disability: axis.disability, sex: "total" }
          : axis.kind === "race"
            ? { race: axis.race, sex: "total" }
            : axis.kind === "sex"
              ? { sex: axis.sex }
              : axis.kind === "el"
                ? { subgroup: axis.el, sex: "total" }
                : null!;
      if (!dims) continue;

      for (const { idx, metric } of metricCols) {
        const v = parseCount(row[idx]);
        if (v.value == null && !v.suppressed) continue;
        out.push({ ...baseRecord(state, year, this.id), metric, ...dims, ...v });
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// 4. Personnel (special-education staffing, FTE)
// ---------------------------------------------------------------------------
const personnel: Idea618Collection = {
  id: "personnel",
  packageId: "fc85541b-d729-4722-8622-e814dae86b5b",
  label: "Personnel",
  about: "Full-time-equivalent special-education teachers, paraprofessionals, and related-services staff.",
  parse(rows, year) {
    const hi = findHeaderIndex(rows);
    if (hi === -1) throw new Error("personnel: no header row");
    const header = cleanHeader(rows, hi);
    const { col, find } = columns(header);
    const STATE = col("State");
    const TYPE = col("Personnel Type");
    // Two blocks: teachers/paraprofessionals, and related-services personnel.
    const TP_TOTAL = find("teachers/paraprofessionals total");
    const TP_QUAL = find("teachers fully certified");
    const RS_TOTAL = find("fully certified/not fully certified total");
    const RS_QUAL = header.indexOf("Fully Certified");

    const out: NormalizedRecord[] = [];
    for (const row of rows.slice(hi + 1)) {
      const state = resolveStateByName(row[STATE] ?? "");
      if (!state) continue;
      const type = (row[TYPE] ?? "").trim();
      if (!type) continue;
      const subgroup = slug(type);

      // A given type populates whichever block it belongs to.
      const total = TP_TOTAL !== -1 ? parseCount(row[TP_TOTAL]) : { value: null, suppressed: false };
      const totalFallback = RS_TOTAL !== -1 ? parseCount(row[RS_TOTAL]) : { value: null, suppressed: false };
      const fte = total.value != null || total.suppressed ? total : totalFallback;
      if (fte.value == null && !fte.suppressed) continue;

      const qual = TP_QUAL !== -1 ? parseCount(row[TP_QUAL]) : { value: null, suppressed: false };
      const qualFallback = RS_QUAL !== -1 ? parseCount(row[RS_QUAL]) : { value: null, suppressed: false };
      const qualified = qual.value != null || qual.suppressed ? qual : qualFallback;

      const base = { ...baseRecord(state, year, this.id), subgroup };
      out.push({ ...base, metric: "personnel_fte", ...fte });
      if (qualified.value != null || qualified.suppressed)
        out.push({ ...base, metric: "personnel_fte_qualified", ...qualified });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// 5. Dispute Resolution (state-level totals, no disaggregation)
// ---------------------------------------------------------------------------
/** Substring of the column label -> metric slug (labels carry OSEP numbering). */
const DISPUTE_METRICS: { match: string; metric: string }[] = [
  { match: "written, signed complaints (wsc) total", metric: "written_complaints_total" },
  { match: "mediation requests total", metric: "mediation_requests_total" },
  { match: "mediations held total", metric: "mediations_held_total" },
  { match: "due process complaints (dpc) total", metric: "due_process_complaints_total" },
  { match: "dpc hearings (fully adjudicated) total", metric: "due_process_hearings_total" },
  { match: "expedited due process complaints (edpc) total", metric: "expedited_due_process_complaints_total" },
];

const dispute: Idea618Collection = {
  id: "dispute-resolution",
  packageId: "19666ae7-6e53-4cb7-8b86-31795955de11",
  label: "Dispute Resolution",
  about: "State complaints, mediations, and due-process hearings filed under IDEA.",
  parse(rows, year) {
    const hi = findHeaderIndex(rows);
    if (hi === -1) throw new Error("dispute: no header row");
    const header = cleanHeader(rows, hi);
    const { col, find } = columns(header);
    const STATE = col("State");
    const metricCols = DISPUTE_METRICS.map((m) => ({ idx: find(m.match), metric: m.metric })).filter(
      (m) => m.idx !== -1,
    );

    const out: NormalizedRecord[] = [];
    for (const row of rows.slice(hi + 1)) {
      const state = resolveStateByName(row[STATE] ?? "");
      if (!state) continue;
      for (const { idx, metric } of metricCols) {
        const v = parseCount(row[idx]);
        if (v.value == null && !v.suppressed) continue;
        out.push({ ...baseRecord(state, year, this.id), metric, ...v });
      }
    }
    return out;
  },
};

/** All modeled IDEA 618 Part B state-level collections. */
export const COLLECTIONS: Idea618Collection[] = [
  childCount,
  exiting,
  discipline,
  personnel,
  dispute,
];

export const COLLECTIONS_BY_ID: Record<string, Idea618Collection> = Object.fromEntries(
  COLLECTIONS.map((c) => [c.id, c]),
);
