/** Display formatting + the slug→label vocabularies the derived data uses. */

export const fmt = (n: number | null | undefined): string =>
  typeof n === "number" ? Math.round(n).toLocaleString("en-US") : "—";

export const fmt1 = (n: number | null | undefined): string =>
  typeof n === "number" ? n.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "—";

export const pct = (x: number | null | undefined, digits = 1): string =>
  typeof x === "number" ? (x * 100).toFixed(digits) + "%" : "—";

/** A "2023-24" style school-year label from its spring year. */
export const schoolYear = (springYear: number): string =>
  `${springYear - 1}–${String(springYear).slice(2)}`;

export const DISABILITY_NAMES: Record<string, string> = {
  all_students: "All disabilities",
  autism: "Autism",
  deaf_blindness: "Deaf-blindness",
  developmental_delay: "Developmental delay",
  emotional_disturbance: "Emotional disturbance",
  hearing_impairment: "Hearing impairment",
  intellectual_disability: "Intellectual disability",
  multiple_disabilities: "Multiple disabilities",
  orthopedic_impairment: "Orthopedic impairment",
  other_health_impairment: "Other health impairment",
  specific_learning_disability: "Specific learning disability",
  speech_language_impairment: "Speech or language impairment",
  traumatic_brain_injury: "Traumatic brain injury",
  visual_impairment: "Visual impairment",
};

export const EXIT_REASON_NAMES: Record<string, string> = {
  graduated_regular_diploma: "Graduated, regular diploma",
  graduated_alternate_diploma: "Graduated, alternate diploma",
  received_certificate: "Received a certificate",
  dropped_out: "Dropped out",
  reached_maximum_age: "Reached maximum age",
  died: "Died",
};

export const disabilityName = (slug: string): string => DISABILITY_NAMES[slug] ?? slug;
export const exitReasonName = (slug: string): string => EXIT_REASON_NAMES[slug] ?? slug;

/** Prettify a personnel-type slug, dropping the "total_" aggregate prefix. */
export function personnelTypeName(slug: string): string {
  const s = slug.replace(/^total_/, "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Shorten the long OSEP LRE setting labels for chart rows. */
export function environmentLabel(env: string): string {
  return env
    .replace(/Inside regular class /, "In regular class ")
    .replace(/ of the day$/, "")
    .replace(/, School Age$/, "");
}
