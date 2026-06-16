/**
 * Shared, source-agnostic data model.
 *
 * Every source (Urban API, IDEA Section 618 CSVs, ...) normalizes into the same
 * tidy/"long" record shape so the web layer reads one schema regardless of origin.
 * Each NormalizedRecord is one observation: a single value for one metric, broken
 * out by whatever dimensions apply (disability, race, sex, environment, ...).
 */

export type SourceId = "urban-crdc" | "idea-618";

export type GeoLevel = "state" | "district" | "school";

export interface NormalizedRecord {
  /** State FIPS code, e.g. "06" for California. The state-agnostic key. */
  stateFips: string;
  /** USPS abbreviation, e.g. "CA". Convenience for display/paths. */
  state: string;
  /** School year's spring year, e.g. 2017 for the 2016-17 collection. */
  year: number;

  source: SourceId;
  /** Specific dataset within the source, e.g. "crdc-enrollment". */
  dataset: string;
  /** What is being counted, e.g. "enrollment", "child_count", "out_of_school_suspensions". */
  metric: string;

  geoLevel: GeoLevel;
  /** NCES leaid (district) or ncessch (school); undefined at state level. */
  geoId?: string;

  // ---- Dimensions (undefined when not applicable to the dataset) ----
  /** Normalized disability category. See DisabilityCategory. */
  disability?: DisabilityCategory;
  race?: string;
  sex?: "male" | "female" | "total";
  /** Least Restrictive Environment / educational setting (IDEA 618). */
  environment?: string;

  /** The observed value. null when suppressed or not reported. */
  value: number | null;
  /** True when the source withheld the value for privacy (e.g. CRDC -3). */
  suppressed: boolean;
}

/**
 * Normalized disability buckets. Source-specific codes map onto these so the UI
 * has a stable vocabulary. CRDC is coarse (IDEA vs 504); IDEA 618 provides the
 * fine-grained federal categories (autism, specific learning disability, ...).
 */
export type DisabilityCategory =
  | "all_students"
  | "no_disability"
  | "idea_any" // any student served under IDEA
  | "section_504_only"
  // Fine-grained IDEA 618 categories (added as the 618 ingest lands):
  | "autism"
  | "deaf_blindness"
  | "developmental_delay"
  | "emotional_disturbance"
  | "hearing_impairment"
  | "intellectual_disability"
  | "multiple_disabilities"
  | "orthopedic_impairment"
  | "other_health_impairment"
  | "specific_learning_disability"
  | "speech_language_impairment"
  | "traumatic_brain_injury"
  | "visual_impairment";

/** CRDC `disability` integer codes -> normalized category. */
export const CRDC_DISABILITY: Record<number, DisabilityCategory | undefined> = {
  0: "no_disability",
  1: "idea_any",
  2: "section_504_only",
  99: "all_students",
};

/** CRDC `sex` integer codes -> normalized value. */
export const CRDC_SEX: Record<number, NormalizedRecord["sex"]> = {
  1: "male",
  2: "female",
  99: "total",
};

/** Values <= this in Urban responses are sentinels, not real counts. */
export const URBAN_SENTINELS = new Set([-1, -2, -3]);
/** -3 specifically means the data was suppressed for privacy. */
export const URBAN_SUPPRESSED = -3;

/** Minimal FIPS <-> USPS map. Extend freely; nothing is hardcoded to one state. */
export const STATES: Record<string, { fips: string; name: string }> = {
  AL: { fips: "01", name: "Alabama" },
  AK: { fips: "02", name: "Alaska" },
  AZ: { fips: "04", name: "Arizona" },
  AR: { fips: "05", name: "Arkansas" },
  CA: { fips: "06", name: "California" },
  CO: { fips: "08", name: "Colorado" },
  CT: { fips: "09", name: "Connecticut" },
  DE: { fips: "10", name: "Delaware" },
  DC: { fips: "11", name: "District of Columbia" },
  FL: { fips: "12", name: "Florida" },
  GA: { fips: "13", name: "Georgia" },
  HI: { fips: "15", name: "Hawaii" },
  ID: { fips: "16", name: "Idaho" },
  IL: { fips: "17", name: "Illinois" },
  IN: { fips: "18", name: "Indiana" },
  IA: { fips: "19", name: "Iowa" },
  KS: { fips: "20", name: "Kansas" },
  KY: { fips: "21", name: "Kentucky" },
  LA: { fips: "22", name: "Louisiana" },
  ME: { fips: "23", name: "Maine" },
  MD: { fips: "24", name: "Maryland" },
  MA: { fips: "25", name: "Massachusetts" },
  MI: { fips: "26", name: "Michigan" },
  MN: { fips: "27", name: "Minnesota" },
  MS: { fips: "28", name: "Mississippi" },
  MO: { fips: "29", name: "Missouri" },
  MT: { fips: "30", name: "Montana" },
  NE: { fips: "31", name: "Nebraska" },
  NV: { fips: "32", name: "Nevada" },
  NH: { fips: "33", name: "New Hampshire" },
  NJ: { fips: "34", name: "New Jersey" },
  NM: { fips: "35", name: "New Mexico" },
  NY: { fips: "36", name: "New York" },
  NC: { fips: "37", name: "North Carolina" },
  ND: { fips: "38", name: "North Dakota" },
  OH: { fips: "39", name: "Ohio" },
  OK: { fips: "40", name: "Oklahoma" },
  OR: { fips: "41", name: "Oregon" },
  PA: { fips: "42", name: "Pennsylvania" },
  RI: { fips: "44", name: "Rhode Island" },
  SC: { fips: "45", name: "South Carolina" },
  SD: { fips: "46", name: "South Dakota" },
  TN: { fips: "47", name: "Tennessee" },
  TX: { fips: "48", name: "Texas" },
  UT: { fips: "49", name: "Utah" },
  VT: { fips: "50", name: "Vermont" },
  VA: { fips: "51", name: "Virginia" },
  WA: { fips: "53", name: "Washington" },
  WV: { fips: "54", name: "West Virginia" },
  WI: { fips: "55", name: "Wisconsin" },
  WY: { fips: "56", name: "Wyoming" },
};

export function resolveState(input: string): { usps: string; fips: string; name: string } {
  const upper = input.toUpperCase();
  // Accept USPS abbreviation.
  if (STATES[upper]) return { usps: upper, ...STATES[upper] };
  // Accept FIPS (with or without leading zero).
  const fips = upper.padStart(2, "0");
  const byFips = Object.entries(STATES).find(([, v]) => v.fips === fips);
  if (byFips) return { usps: byFips[0], ...byFips[1] };
  // Accept full name.
  const byName = Object.entries(STATES).find(([, v]) => v.name.toLowerCase() === input.toLowerCase());
  if (byName) return { usps: byName[0], ...byName[1] };
  throw new Error(`Unknown state: "${input}". Use a USPS abbreviation (e.g. CA), FIPS (e.g. 6), or full name.`);
}
