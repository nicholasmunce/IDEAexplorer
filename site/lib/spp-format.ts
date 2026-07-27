/** Display vocabulary for the SPP/APR views. */

import type { Comparability, Direction, MetSource } from "./spp-types";

/**
 * Reports are keyed by federal fiscal year, which runs with the school year:
 * FFY 2023 covers 2023–24 and is submitted in February 2025.
 */
export const ffyLabel = (ffy: number): string => `FFY ${ffy}`;
export const ffySchoolYear = (ffy: number): string => `${ffy}–${String(ffy + 1).slice(2)}`;
export const ffyLong = (ffy: number): string => `FFY ${ffy} (${ffySchoolYear(ffy)})`;

/** SPP/APR values are percentages; `null` means not reported or suppressed. */
export const sppPct = (v: number | null | undefined, digits = 1): string =>
  typeof v === "number" ? `${v.toFixed(digits)}%` : "—";

/** Signed percentage-point change, for year-over-year movement. */
export const sppDelta = (v: number, digits = 1): string =>
  `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)} pts`;

export const DETERMINATIONS = [
  "Meets Requirements",
  "Needs Assistance",
  "Needs Intervention",
  "Needs Substantial Intervention",
] as const;

/** Slug for the CSS class that colours a determination chip. */
export function determinationSlug(d: string | null): string {
  if (!d) return "none";
  const s = d.toLowerCase();
  if (s.includes("substantial")) return "substantial";
  if (s.includes("intervention")) return "intervention";
  if (s.includes("assistance")) return "assistance";
  if (s.includes("meets")) return "meets";
  return "none";
}

/** Compact determination label for dense grids. */
export function determinationShort(d: string | null): string {
  switch (determinationSlug(d)) {
    case "meets":
      return "MR";
    case "assistance":
      return "NA";
    case "intervention":
      return "NI";
    case "substantial":
      return "NSI";
    default:
      return "—";
  }
}

export const COMPARABILITY_LABEL: Record<Comparability, string> = {
  federal: "Comparable across states",
  mixed: "Broadly comparable",
  "state-defined": "Not comparable across states",
};

export const COMPARABILITY_BLURB: Record<Comparability, string> = {
  federal:
    "One federal definition and one federal data source, so states can be read side by side.",
  mixed:
    "Federally framed, but states fill in a definition detail. Differences between states are meaningful but not exact.",
  "state-defined":
    "Each state sets the instrument, threshold, or population, so the levels measure different things. Read each state against its own target instead of against other states.",
};

/** How a target verdict should be described, given where it came from. */
export function metLabel(met: boolean | null, source: MetSource): string {
  if (source === "not-applicable") return "No target verdict";
  if (met === true) return "Met target";
  if (met === false) return "Did not meet target";
  return "No verdict";
}

export function metSourceNote(source: MetSource): string | null {
  switch (source) {
    case "computed":
      return "Verdict calculated by comparing the reported value to the target — the report did not print one for this year.";
    case "not-applicable":
      return "The state reported no verdict for this year. FFY 2020 reset every state's baseline, so the target equals the baseline and no verdict is owed.";
    default:
      return null;
  }
}

/** "higher"/"lower" rendered for a reader. */
export const directionPhrase = (d: Direction): string =>
  d === "higher" ? "Higher is better" : "Lower is better";

/** Did this year's move go the right way for this measure? */
export function improved(delta: number, direction: Direction): boolean {
  return direction === "higher" ? delta > 0 : delta < 0;
}
