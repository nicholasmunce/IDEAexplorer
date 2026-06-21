/**
 * Build a per-jurisdiction "profile" from its normalized IDEA 618 facts: the
 * precomputed, web-ready view (headline figures, category/LRE breakdowns, and
 * multi-year series) so the static site does no heavy joins at request time.
 *
 * Everything is defensive — a collection or year that wasn't ingested simply
 * yields a null section, never an error.
 */

import type { NormalizedRecord, StateRef } from "../schema.ts";

type R = NormalizedRecord;
const num = (x: number | null | undefined): number | null => (typeof x === "number" ? x : null);
const ratio = (a: number | null, b: number | null): number | null =>
  a != null && b != null && b > 0 ? a / b : null;

/** Years (ascending) for which a dataset has any real value. */
function yearsOf(recs: R[], dataset: string): number[] {
  return [...new Set(recs.filter((r) => r.dataset === dataset && r.value != null).map((r) => r.year))].sort(
    (a, b) => a - b,
  );
}

/** First matching value for a fully-specified key, or null. */
function valueOf(recs: R[], q: Partial<R> & { dataset: string; metric: string }): number | null {
  const hit = recs.find(
    (r) =>
      r.dataset === q.dataset &&
      r.metric === q.metric &&
      r.year === q.year &&
      (q.disability === undefined || r.disability === q.disability) &&
      (q.environment === undefined || r.environment === q.environment) &&
      (q.subgroup === undefined || r.subgroup === q.subgroup) &&
      (q.sex === undefined || r.sex === q.sex),
  );
  return hit ? num(hit.value) : null;
}

const TOTAL_SCHOOL_AGE = "Total, School Age";

function childCountSection(recs: R[]) {
  const dataset = "child-count-environments";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;
  const latestYear = years[years.length - 1]!;
  const served = (year: number) =>
    valueOf(recs, { dataset, metric: "child_count", year, disability: "all_students", environment: TOTAL_SCHOOL_AGE, sex: "total" });

  const totalServed = served(latestYear);
  const byCategory = recs
    .filter(
      (r) =>
        r.dataset === dataset &&
        r.year === latestYear &&
        r.metric === "child_count" &&
        r.environment === TOTAL_SCHOOL_AGE &&
        r.sex === "total" &&
        r.disability !== "all_students" &&
        (r.value ?? 0) > 0,
    )
    .map((r) => ({ disability: r.disability!, value: r.value! }))
    .sort((a, b) => b.value - a.value);

  const byEnvironment = recs
    .filter(
      (r) =>
        r.dataset === dataset &&
        r.year === latestYear &&
        r.metric === "child_count" &&
        r.disability === "all_students" &&
        r.sex === "total" &&
        r.environment &&
        r.environment !== TOTAL_SCHOOL_AGE &&
        !r.environment.includes("Early Childhood") &&
        (r.value ?? 0) > 0,
    )
    .map((r) => ({ environment: r.environment!, value: r.value!, share: ratio(r.value, totalServed) }))
    .sort((a, b) => b.value - a.value);

  return {
    latestYear,
    years,
    totalServed,
    byCategory,
    byEnvironment,
    totalServedByYear: years.map((year) => ({ year, value: served(year) })),
  };
}

const EXIT_DENOMINATOR = "total_exiting_school";

function exitingSection(recs: R[]) {
  const dataset = "exiting";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;
  const latestYear = years[years.length - 1]!;
  const exit = (year: number, subgroup: string) =>
    valueOf(recs, { dataset, metric: "exit_count", year, disability: "all_students", subgroup, sex: "total" });

  const leavers = (year: number) => exit(year, EXIT_DENOMINATOR);
  const gradRate = (year: number) => ratio(exit(year, "graduated_regular_diploma"), leavers(year));

  const REASONS = [
    "graduated_regular_diploma",
    "graduated_alternate_diploma",
    "received_certificate",
    "dropped_out",
    "reached_maximum_age",
    "died",
  ];
  const denom = leavers(latestYear);
  const byReason = REASONS.map((reason) => {
    const value = exit(latestYear, reason);
    return { reason, value, share: ratio(value, denom) };
  }).filter((r) => r.value != null);

  return {
    latestYear,
    years,
    denominator: EXIT_DENOMINATOR,
    totalLeavers: denom,
    graduationRateRegular: gradRate(latestYear),
    dropoutRate: ratio(exit(latestYear, "dropped_out"), denom),
    byReason,
    graduationRateByYear: years.map((year) => ({ year, rate: gradRate(year) })),
  };
}

function disciplineSection(recs: R[]) {
  const dataset = "discipline";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;
  const latestYear = years[years.length - 1]!;
  const disc = (year: number, metric: string) =>
    valueOf(recs, { dataset, metric, year, disability: "all_students", sex: "total" });

  return {
    latestYear,
    years,
    removalsTotal: disc(latestYear, "disciplinary_removals_total"),
    ossMoreThan10Days: disc(latestYear, "oss_more_than_10_days"),
    ossTenDaysOrLess: disc(latestYear, "oss_10_days_or_less"),
    removalsTotalByYear: years.map((year) => ({ year, value: disc(year, "disciplinary_removals_total") })),
  };
}

function personnelSection(recs: R[]) {
  const dataset = "personnel";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;
  const latestYear = years[years.length - 1]!;
  // "Total ..." rows already aggregate the age-band ("... for School Age /
  // Early Childhood") rows, so drop those sub-bands to avoid double counting.
  const types = recs.filter(
    (r) =>
      r.dataset === dataset &&
      r.year === latestYear &&
      r.metric === "personnel_fte" &&
      (r.value ?? 0) > 0 &&
      !/_for_(school_age|early_childhood)/.test(r.subgroup ?? ""),
  );
  const byType = types
    .map((r) => ({ type: r.subgroup!, fte: r.value! }))
    .sort((a, b) => b.fte - a.fte)
    .slice(0, 12);
  const totalFte = types.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const headline = (subgroup: string) => valueOf(recs, { dataset, metric: "personnel_fte", year: latestYear, subgroup });

  return {
    latestYear,
    years,
    totalFte: totalFte || null,
    specialEducationTeachers: headline("total_special_education_teachers"),
    paraprofessionals: headline("total_special_education_paraprofessionals"),
    byType,
  };
}

function disputeSection(recs: R[]) {
  const dataset = "dispute-resolution";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;
  const latestYear = years[years.length - 1]!;
  const m = (metric: string) => valueOf(recs, { dataset, metric, year: latestYear });

  return {
    latestYear,
    years,
    writtenComplaintsTotal: m("written_complaints_total"),
    mediationsHeldTotal: m("mediations_held_total"),
    dueProcessComplaintsTotal: m("due_process_complaints_total"),
    dueProcessHearingsTotal: m("due_process_hearings_total"),
  };
}

export function buildProfile(state: StateRef, recs: R[]) {
  const collections: Record<string, { years: number[]; latestYear: number }> = {};
  for (const dataset of new Set(recs.map((r) => r.dataset))) {
    const years = yearsOf(recs, dataset);
    if (years.length) collections[dataset] = { years, latestYear: years[years.length - 1]! };
  }

  return {
    state,
    generatedAt: new Date().toISOString(),
    collections,
    childCount: childCountSection(recs),
    exiting: exitingSection(recs),
    discipline: disciplineSection(recs),
    personnel: personnelSection(recs),
    dispute: disputeSection(recs),
  };
}
