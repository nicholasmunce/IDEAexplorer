/**
 * Build a per-jurisdiction "profile" from its normalized IDEA 618 facts: the
 * precomputed, web-ready view (headline figures, category/LRE breakdowns, and
 * multi-year series) so the static site does no heavy joins at request time.
 *
 * Every section is keyed **by year**, not collapsed to the latest one, because
 * the site lets the reader pick a year and compare across them. Each year also
 * carries the rates that make cross-jurisdiction comparison meaningful — raw
 * counts put California and Wyoming on incomparable scales.
 *
 * Everything is defensive — a collection or year that wasn't ingested simply
 * yields a null section, never an error.
 */

import type { NormalizedRecord, StateRef } from "../schema.ts";

type R = NormalizedRecord;
const num = (x: number | null | undefined): number | null => (typeof x === "number" ? x : null);
const ratio = (a: number | null, b: number | null): number | null =>
  a != null && b != null && b > 0 ? a / b : null;
/** Rate per `per` units of the denominator, e.g. removals per 1,000 students served. */
const ratePer = (a: number | null, b: number | null, per: number): number | null => {
  const r = ratio(a, b);
  return r == null ? null : r * per;
};

/** Years (ascending) for which a dataset has any real value. */
function yearsOf(recs: R[], dataset: string): number[] {
  return [...new Set(recs.filter((r) => r.dataset === dataset && r.value != null).map((r) => r.year))].sort(
    (a, b) => a - b,
  );
}

/** First matching record for a fully-specified key. */
function findOne(recs: R[], q: Partial<R> & { dataset: string; metric: string }): R | undefined {
  return recs.find(
    (r) =>
      r.dataset === q.dataset &&
      r.metric === q.metric &&
      r.year === q.year &&
      (q.disability === undefined || r.disability === q.disability) &&
      (q.environment === undefined || r.environment === q.environment) &&
      (q.subgroup === undefined || r.subgroup === q.subgroup) &&
      (q.sex === undefined || r.sex === q.sex),
  );
}

/** First matching value for a fully-specified key, or null. */
function valueOf(recs: R[], q: Partial<R> & { dataset: string; metric: string }): number | null {
  const hit = findOne(recs, q);
  return hit ? num(hit.value) : null;
}

/**
 * Collects the field names whose value is null *because OSEP withheld it*, not
 * because it was never collected. The UI renders these as "withheld for privacy"
 * rather than as a gap or, worse, a zero — at state level this is rare (under 2%
 * of records) but it lands almost entirely on the small jurisdictions that a
 * comparison view puts side by side with the large ones.
 */
class Suppression {
  private readonly keys = new Set<string>();
  note(field: string, rec: R | undefined) {
    if (rec?.suppressed) this.keys.add(field);
  }
  list(): string[] {
    return [...this.keys].sort();
  }
}

const TOTAL_SCHOOL_AGE = "Total, School Age";

// ---------------------------------------------------------------------------
// Shapes — mirrored in site/lib/types.ts, and the contract metrics.ts reads.
// ---------------------------------------------------------------------------

/** A section: which years exist, and one entry per year. */
export interface Section<Y> {
  latestYear: number;
  years: number[];
  byYear: Record<number, Y>;
}

export interface ChildCountYear {
  totalServed: number | null;
  byCategory: { disability: string; value: number; share: number | null }[];
  byEnvironment: { environment: string; value: number; share: number | null }[];
  /** Total public-school enrollment (CCD) used as the identification denominator. */
  enrollment: number | null;
  /** CCD vintage the enrollment came from — lags the IDEA year when unpublished. */
  enrollmentYear: number | null;
  identificationRate: number | null;
  suppressed: string[];
}

export interface ExitingYear {
  totalLeavers: number | null;
  graduationRateRegular: number | null;
  dropoutRate: number | null;
  byReason: { reason: string; value: number | null; share: number | null; suppressed: boolean }[];
  suppressed: string[];
}

export interface DisciplineYear {
  removalsTotal: number | null;
  ossMoreThan10Days: number | null;
  ossTenDaysOrLess: number | null;
  issMoreThan10Days: number | null;
  issTenDaysOrLess: number | null;
  unilateralRemovals: number | null;
  removalsPer1000Served: number | null;
  ossMoreThan10DaysPer1000Served: number | null;
  suppressed: string[];
}

export interface PersonnelYear {
  totalFte: number | null;
  specialEducationTeachers: number | null;
  paraprofessionals: number | null;
  byType: { type: string; fte: number }[];
  studentsPerSpedTeacher: number | null;
  parasPer1000Served: number | null;
  suppressed: string[];
}

export interface DisputeYear {
  writtenComplaintsTotal: number | null;
  mediationRequestsTotal: number | null;
  mediationsHeldTotal: number | null;
  dueProcessComplaintsTotal: number | null;
  dueProcessHearingsTotal: number | null;
  writtenComplaintsPer10kServed: number | null;
  dueProcessComplaintsPer10kServed: number | null;
  suppressed: string[];
}

export interface Profile {
  state: StateRef;
  generatedAt: string;
  collections: Record<string, { years: number[]; latestYear: number }>;
  childCount: Section<ChildCountYear> | null;
  exiting: (Section<ExitingYear> & { denominator: string }) | null;
  discipline: Section<DisciplineYear> | null;
  personnel: Section<PersonnelYear> | null;
  dispute: Section<DisputeYear> | null;
}

// ---------------------------------------------------------------------------
// Child count & educational environments
// ---------------------------------------------------------------------------

function childCountSection(
  recs: R[],
  enrollmentByYear: Map<number, { value: number | null; ccdYear: number | null }>,
): Section<ChildCountYear> | null {
  const dataset = "child-count-environments";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;

  const byYear: Record<number, ChildCountYear> = {};
  for (const year of years) {
    const sup = new Suppression();
    const totalRec = findOne(recs, {
      dataset,
      metric: "child_count",
      year,
      disability: "all_students",
      environment: TOTAL_SCHOOL_AGE,
      sex: "total",
    });
    sup.note("totalServed", totalRec);
    const totalServed = totalRec ? num(totalRec.value) : null;

    const byCategory = recs
      .filter(
        (r) =>
          r.dataset === dataset &&
          r.year === year &&
          r.metric === "child_count" &&
          r.environment === TOTAL_SCHOOL_AGE &&
          r.sex === "total" &&
          r.disability !== "all_students" &&
          (r.value ?? 0) > 0,
      )
      .map((r) => ({ disability: r.disability!, value: r.value!, share: ratio(r.value, totalServed) }))
      .sort((a, b) => b.value - a.value);

    const byEnvironment = recs
      .filter(
        (r) =>
          r.dataset === dataset &&
          r.year === year &&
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

    const enrollment = enrollmentByYear.get(year);
    byYear[year] = {
      totalServed,
      byCategory,
      byEnvironment,
      enrollment: enrollment?.value ?? null,
      enrollmentYear: enrollment?.ccdYear ?? null,
      identificationRate: ratio(totalServed, enrollment?.value ?? null),
      suppressed: sup.list(),
    };
  }

  return { latestYear: years[years.length - 1]!, years, byYear };
}

// ---------------------------------------------------------------------------
// Exiting
// ---------------------------------------------------------------------------

const EXIT_DENOMINATOR = "total_exiting_school";
const EXIT_REASONS = [
  "graduated_regular_diploma",
  "graduated_alternate_diploma",
  "received_certificate",
  "dropped_out",
  "reached_maximum_age",
  "died",
];

function exitingSection(recs: R[]): (Section<ExitingYear> & { denominator: string }) | null {
  const dataset = "exiting";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;

  const byYear: Record<number, ExitingYear> = {};
  for (const year of years) {
    const sup = new Suppression();
    const exitRec = (subgroup: string) =>
      findOne(recs, { dataset, metric: "exit_count", year, disability: "all_students", subgroup, sex: "total" });
    const exit = (subgroup: string) => {
      const rec = exitRec(subgroup);
      return rec ? num(rec.value) : null;
    };

    const denomRec = exitRec(EXIT_DENOMINATOR);
    sup.note("totalLeavers", denomRec);
    const denom = denomRec ? num(denomRec.value) : null;

    const byReason = EXIT_REASONS.map((reason) => {
      const rec = exitRec(reason);
      const value = rec ? num(rec.value) : null;
      return { reason, value, share: ratio(value, denom), suppressed: rec?.suppressed === true };
    }).filter((r) => r.value != null || r.suppressed);

    byYear[year] = {
      totalLeavers: denom,
      graduationRateRegular: ratio(exit("graduated_regular_diploma"), denom),
      dropoutRate: ratio(exit("dropped_out"), denom),
      byReason,
      suppressed: sup.list(),
    };
  }

  return { latestYear: years[years.length - 1]!, years, denominator: EXIT_DENOMINATOR, byYear };
}

// ---------------------------------------------------------------------------
// Discipline
// ---------------------------------------------------------------------------

function disciplineSection(recs: R[], servedByYear: Map<number, number | null>): Section<DisciplineYear> | null {
  const dataset = "discipline";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;

  const byYear: Record<number, DisciplineYear> = {};
  for (const year of years) {
    const sup = new Suppression();
    const disc = (field: string, metric: string) => {
      const rec = findOne(recs, { dataset, metric, year, disability: "all_students", sex: "total" });
      sup.note(field, rec);
      return rec ? num(rec.value) : null;
    };

    const removalsTotal = disc("removalsTotal", "disciplinary_removals_total");
    const ossMoreThan10Days = disc("ossMoreThan10Days", "oss_more_than_10_days");
    const served = servedByYear.get(year) ?? null;

    byYear[year] = {
      removalsTotal,
      ossMoreThan10Days,
      ossTenDaysOrLess: disc("ossTenDaysOrLess", "oss_10_days_or_less"),
      issMoreThan10Days: disc("issMoreThan10Days", "iss_more_than_10_days"),
      issTenDaysOrLess: disc("issTenDaysOrLess", "iss_10_days_or_less"),
      unilateralRemovals: disc("unilateralRemovals", "unilateral_removal_to_iaes"),
      // Denominator is students *served under IDEA*, not total enrollment — only
      // students with an IEP can be counted in this collection at all.
      removalsPer1000Served: ratePer(removalsTotal, served, 1000),
      ossMoreThan10DaysPer1000Served: ratePer(ossMoreThan10Days, served, 1000),
      suppressed: sup.list(),
    };
  }

  return { latestYear: years[years.length - 1]!, years, byYear };
}

// ---------------------------------------------------------------------------
// Personnel
// ---------------------------------------------------------------------------

function personnelSection(recs: R[], servedByYear: Map<number, number | null>): Section<PersonnelYear> | null {
  const dataset = "personnel";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;

  const byYear: Record<number, PersonnelYear> = {};
  for (const year of years) {
    const sup = new Suppression();
    // "Total ..." rows already aggregate the age-band ("... for School Age /
    // Early Childhood") rows, so drop those sub-bands to avoid double counting.
    const types = recs.filter(
      (r) =>
        r.dataset === dataset &&
        r.year === year &&
        r.metric === "personnel_fte" &&
        (r.value ?? 0) > 0 &&
        !/_for_(school_age|early_childhood)/.test(r.subgroup ?? ""),
    );
    const byType = types
      .map((r) => ({ type: r.subgroup!, fte: r.value! }))
      .sort((a, b) => b.fte - a.fte)
      .slice(0, 12);
    const totalFte = types.reduce((sum, r) => sum + (r.value ?? 0), 0) || null;

    const headline = (field: string, subgroup: string) => {
      const rec = findOne(recs, { dataset, metric: "personnel_fte", year, subgroup });
      sup.note(field, rec);
      return rec ? num(rec.value) : null;
    };
    const teachers = headline("specialEducationTeachers", "total_special_education_teachers");
    const paras = headline("paraprofessionals", "total_special_education_paraprofessionals");
    const served = servedByYear.get(year) ?? null;

    byYear[year] = {
      totalFte,
      specialEducationTeachers: teachers,
      paraprofessionals: paras,
      byType,
      studentsPerSpedTeacher: ratio(served, teachers),
      parasPer1000Served: ratePer(paras, served, 1000),
      suppressed: sup.list(),
    };
  }

  return { latestYear: years[years.length - 1]!, years, byYear };
}

// ---------------------------------------------------------------------------
// Dispute resolution
// ---------------------------------------------------------------------------

function disputeSection(recs: R[], servedByYear: Map<number, number | null>): Section<DisputeYear> | null {
  const dataset = "dispute-resolution";
  const years = yearsOf(recs, dataset);
  if (!years.length) return null;

  const byYear: Record<number, DisputeYear> = {};
  for (const year of years) {
    const sup = new Suppression();
    const m = (field: string, metric: string) => {
      const rec = findOne(recs, { dataset, metric, year });
      sup.note(field, rec);
      return rec ? num(rec.value) : null;
    };

    const written = m("writtenComplaintsTotal", "written_complaints_total");
    const dueProcess = m("dueProcessComplaintsTotal", "due_process_complaints_total");
    const served = servedByYear.get(year) ?? null;

    byYear[year] = {
      writtenComplaintsTotal: written,
      mediationRequestsTotal: m("mediationRequestsTotal", "mediation_requests_total"),
      mediationsHeldTotal: m("mediationsHeldTotal", "mediations_held_total"),
      dueProcessComplaintsTotal: dueProcess,
      dueProcessHearingsTotal: m("dueProcessHearingsTotal", "due_process_hearings_total"),
      writtenComplaintsPer10kServed: ratePer(written, served, 10_000),
      dueProcessComplaintsPer10kServed: ratePer(dueProcess, served, 10_000),
      suppressed: sup.list(),
    };
  }

  return { latestYear: years[years.length - 1]!, years, byYear };
}

// ---------------------------------------------------------------------------

export function buildProfile(state: StateRef, recs: R[]): Profile {
  const collections: Record<string, { years: number[]; latestYear: number }> = {};
  for (const dataset of new Set(recs.map((r) => r.dataset))) {
    const years = yearsOf(recs, dataset);
    if (years.length) collections[dataset] = { years, latestYear: years[years.length - 1]! };
  }

  // Enrollment (CCD) and students-served are the two denominators every other
  // section normalizes against, so resolve them once up front.
  const enrollmentByYear = new Map<number, { value: number | null; ccdYear: number | null }>();
  for (const r of recs) {
    if (r.dataset !== "enrollment" || r.metric !== "total_enrollment") continue;
    const ccdYear = Number(/^ccd_(\d+)$/.exec(r.subgroup ?? "")?.[1] ?? NaN);
    enrollmentByYear.set(r.year, { value: num(r.value), ccdYear: Number.isNaN(ccdYear) ? null : ccdYear });
  }

  const servedByYear = new Map<number, number | null>();
  for (const year of yearsOf(recs, "child-count-environments")) {
    servedByYear.set(
      year,
      valueOf(recs, {
        dataset: "child-count-environments",
        metric: "child_count",
        year,
        disability: "all_students",
        environment: TOTAL_SCHOOL_AGE,
        sex: "total",
      }),
    );
  }

  return {
    state,
    generatedAt: new Date().toISOString(),
    collections,
    childCount: childCountSection(recs, enrollmentByYear),
    exiting: exitingSection(recs),
    discipline: disciplineSection(recs, servedByYear),
    personnel: personnelSection(recs, servedByYear),
    dispute: disputeSection(recs, servedByYear),
  };
}
