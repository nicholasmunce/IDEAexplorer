/**
 * The registry of comparable metrics — the single definition of what can be put
 * side by side across jurisdictions and years.
 *
 * Two rules shape this list:
 *
 * 1. **Rates first.** Comparing California's 770,697 students served with
 *    Wyoming's 14,000 says nothing about either. Every count that has a sensible
 *    denominator is paired with a normalized twin, and the UI defaults to the
 *    rate.
 * 2. **Name the denominator.** Some rates divide by total public-school
 *    enrollment (CCD) and some by students *served under IDEA* — a discipline
 *    removal can only happen to a student who already has an IEP. Conflating the
 *    two would quietly change what a number means, so each metric states which
 *    it uses and the UI repeats it.
 *
 * `higherIsBetter` is set only where the direction is genuinely uncontroversial
 * (graduating is good, dropping out is not). Identification rate has no "good"
 * direction — both under- and over-identification are real problems — so it is
 * deliberately left undefined and the UI renders it without valence.
 */

import type { Profile } from "./profile.ts";

export type MetricUnit = "count" | "percent" | "rate" | "ratio";

export interface MetricDef {
  id: string;
  /** Full label, e.g. "Students served as a share of enrollment". */
  label: string;
  /** Compact label for table headers and legends. */
  short: string;
  /** Dataset id this comes from — drives grouping and year availability. */
  collection: string;
  unit: MetricUnit;
  /** Human phrase naming the denominator, e.g. "per 1,000 students served". */
  denominator?: string;
  /** Only set where the direction is uncontroversial. */
  higherIsBetter?: boolean;
  about: string;
  /**
   * The profile field this metric depends on. When OSEP withheld that field, the
   * metric is null *for privacy* rather than simply absent — a distinction the UI
   * must keep, since "withheld" and "not collected" mean different things and
   * neither means zero.
   */
  suppressionKey?: string;
  /** Pull this metric out of one jurisdiction-year. */
  get(profile: Profile, year: number): number | null;
}

/** Which profile section each collection's metrics live in. */
export const SECTION_BY_COLLECTION: Record<string, keyof Profile> = {
  "child-count-environments": "childCount",
  exiting: "exiting",
  discipline: "discipline",
  personnel: "personnel",
  "dispute-resolution": "dispute",
};

// Denominator phrases are written to follow "Reported ..." so every call site
// can print them without stitching grammar together.
const ENROLLMENT = "as a share of total public-school enrollment";
const SERVED = "as a share of students served under IDEA";
const PER_1K_ENROLLED = "per 1,000 students enrolled";
const PER_1K_SERVED = "per 1,000 students served under IDEA";
const PER_10K_SERVED = "per 10,000 students served under IDEA";

/** Environment labels, as they appear in the canonicalized facts. */
const ENV = {
  regular80: "Inside regular class 80% or more of the day",
  regular40to79: "Inside regular class 40% through 79% of the day",
  regularUnder40: "Inside regular class less than 40% of the day",
  separateSchool: "Separate School, School Age",
} as const;

const envShare = (profile: Profile, year: number, environment: string): number | null =>
  profile.childCount?.byYear[year]?.byEnvironment.find((e) => e.environment === environment)?.share ?? null;

const categoryRate = (profile: Profile, year: number, disability: string): number | null => {
  const cc = profile.childCount?.byYear[year];
  if (!cc?.enrollment) return null;
  const hit = cc.byCategory.find((c) => c.disability === disability);
  return hit ? (hit.value / cc.enrollment) * 1000 : null;
};

/** The disability categories large enough to compare meaningfully across states. */
const COMPARED_CATEGORIES: { disability: string; label: string }[] = [
  { disability: "specific_learning_disability", label: "Specific learning disability" },
  { disability: "speech_language_impairment", label: "Speech or language impairment" },
  { disability: "other_health_impairment", label: "Other health impairment" },
  { disability: "autism", label: "Autism" },
  { disability: "emotional_disturbance", label: "Emotional disturbance" },
  { disability: "intellectual_disability", label: "Intellectual disability" },
];

export const METRICS: MetricDef[] = [
  // ---- Child count & environments -----------------------------------------
  {
    id: "identification_rate",
    suppressionKey: "totalServed",
    label: "Students served under IDEA, as a share of enrollment",
    short: "Identification rate",
    collection: "child-count-environments",
    unit: "percent",
    denominator: ENROLLMENT,
    about:
      "Share of all public-school students ages 6–21 who have an IEP. There is no target value — both under-identification and over-identification are documented problems, so read differences as questions rather than scores.",
    get: (p, y) => p.childCount?.byYear[y]?.identificationRate ?? null,
  },
  {
    id: "total_served",
    suppressionKey: "totalServed",
    label: "Students served under IDEA",
    short: "Students served",
    collection: "child-count-environments",
    unit: "count",
    about: "Children ages 6–21 with an IEP, as reported in the federal child count.",
    get: (p, y) => p.childCount?.byYear[y]?.totalServed ?? null,
  },
  {
    id: "pct_regular_class_80",
    label: "In a regular class 80% or more of the day",
    short: "In regular class ≥80%",
    collection: "child-count-environments",
    unit: "percent",
    denominator: SERVED,
    higherIsBetter: true,
    about:
      "The most-included least-restrictive-environment band. IDEA requires students be educated with non-disabled peers to the maximum extent appropriate.",
    get: (p, y) => envShare(p, y, ENV.regular80),
  },
  {
    id: "pct_regular_class_40_79",
    label: "In a regular class 40–79% of the day",
    short: "In regular class 40–79%",
    collection: "child-count-environments",
    unit: "percent",
    denominator: SERVED,
    about: "The middle least-restrictive-environment band — part-time in the general classroom.",
    get: (p, y) => envShare(p, y, ENV.regular40to79),
  },
  {
    id: "pct_regular_class_under_40",
    label: "In a regular class less than 40% of the day",
    short: "In regular class <40%",
    collection: "child-count-environments",
    unit: "percent",
    denominator: SERVED,
    higherIsBetter: false,
    about: "The most-separated band within a regular school building.",
    get: (p, y) => envShare(p, y, ENV.regularUnder40),
  },
  {
    id: "pct_separate_school",
    label: "In a separate school",
    short: "In separate school",
    collection: "child-count-environments",
    unit: "percent",
    denominator: SERVED,
    higherIsBetter: false,
    about: "Students educated outside a regular school building entirely.",
    get: (p, y) => envShare(p, y, ENV.separateSchool),
  },
  ...COMPARED_CATEGORIES.map(
    ({ disability, label }): MetricDef => ({
      id: `rate_${disability}`,
      label: `${label} — identified per 1,000 students`,
      short: label,
      collection: "child-count-environments",
      unit: "rate",
      denominator: PER_1K_ENROLLED,
      about: `Students identified with ${label.toLowerCase()} per 1,000 enrolled. Category definitions are set by each state within federal criteria, so cross-state differences partly reflect identification practice, not just prevalence.`,
      get: (p, y) => categoryRate(p, y, disability),
    }),
  ),

  // ---- Exiting -------------------------------------------------------------
  {
    id: "graduation_rate",
    suppressionKey: "totalLeavers",
    label: "Graduated with a regular high school diploma",
    short: "Graduation rate",
    collection: "exiting",
    unit: "percent",
    denominator: "as a share of students ages 14–21 who left school",
    higherIsBetter: true,
    about:
      "Share of students with disabilities who left school with a regular diploma. This is an exiting-cohort rate, not the four-year adjusted cohort graduation rate reported elsewhere — the two are not interchangeable.",
    get: (p, y) => p.exiting?.byYear[y]?.graduationRateRegular ?? null,
  },
  {
    id: "dropout_rate",
    suppressionKey: "totalLeavers",
    label: "Dropped out",
    short: "Dropout rate",
    collection: "exiting",
    unit: "percent",
    denominator: "as a share of students ages 14–21 who left school",
    higherIsBetter: false,
    about: "Share of students with disabilities who left school by dropping out.",
    get: (p, y) => p.exiting?.byYear[y]?.dropoutRate ?? null,
  },
  {
    id: "total_leavers",
    suppressionKey: "totalLeavers",
    label: "Students who left school",
    short: "Total leavers",
    collection: "exiting",
    unit: "count",
    about: "Students ages 14–21 with disabilities who exited school in the reporting year.",
    get: (p, y) => p.exiting?.byYear[y]?.totalLeavers ?? null,
  },

  // ---- Discipline ----------------------------------------------------------
  {
    id: "removals_per_1000_served",
    suppressionKey: "removalsTotal",
    label: "Disciplinary removals per 1,000 students served",
    short: "Removals per 1,000",
    collection: "discipline",
    unit: "rate",
    denominator: PER_1K_SERVED,
    higherIsBetter: false,
    about:
      "All disciplinary removals — in- and out-of-school suspensions, expulsions, and removals to alternative settings — counted as events, so one student can appear more than once.",
    get: (p, y) => p.discipline?.byYear[y]?.removalsPer1000Served ?? null,
  },
  {
    id: "oss_over_10_per_1000_served",
    suppressionKey: "ossMoreThan10Days",
    label: "Out-of-school suspensions over 10 days, per 1,000 students served",
    short: "OSS >10 days per 1,000",
    collection: "discipline",
    unit: "rate",
    denominator: PER_1K_SERVED,
    higherIsBetter: false,
    about:
      "Long removals, which trigger additional IDEA protections. A useful signal because the threshold is federally defined rather than locally set.",
    get: (p, y) => p.discipline?.byYear[y]?.ossMoreThan10DaysPer1000Served ?? null,
  },
  {
    id: "removals_total",
    suppressionKey: "removalsTotal",
    label: "Total disciplinary removals",
    short: "Removals",
    collection: "discipline",
    unit: "count",
    higherIsBetter: false,
    about: "Count of all disciplinary removals of students with disabilities.",
    get: (p, y) => p.discipline?.byYear[y]?.removalsTotal ?? null,
  },

  // ---- Personnel -----------------------------------------------------------
  {
    id: "students_per_sped_teacher",
    suppressionKey: "specialEducationTeachers",
    label: "Students served per special-education teacher",
    short: "Students per teacher",
    collection: "personnel",
    unit: "ratio",
    denominator: "as students served per teacher FTE",
    higherIsBetter: false,
    about:
      "Caseload proxy: students with IEPs divided by special-education teacher full-time equivalents. It is not a class size — teachers serve students across settings and schedules.",
    get: (p, y) => p.personnel?.byYear[y]?.studentsPerSpedTeacher ?? null,
  },
  {
    id: "paras_per_1000_served",
    suppressionKey: "paraprofessionals",
    label: "Paraprofessionals per 1,000 students served",
    short: "Paras per 1,000",
    collection: "personnel",
    unit: "rate",
    denominator: PER_1K_SERVED,
    about: "Paraprofessional FTE relative to the population served. Staffing models vary widely by state.",
    get: (p, y) => p.personnel?.byYear[y]?.parasPer1000Served ?? null,
  },
  {
    id: "sped_teachers_fte",
    suppressionKey: "specialEducationTeachers",
    label: "Special-education teachers (FTE)",
    short: "Teacher FTE",
    collection: "personnel",
    unit: "count",
    about: "Full-time-equivalent special-education teachers employed to serve students with disabilities.",
    get: (p, y) => p.personnel?.byYear[y]?.specialEducationTeachers ?? null,
  },

  // ---- Dispute resolution --------------------------------------------------
  {
    id: "complaints_per_10k_served",
    suppressionKey: "writtenComplaintsTotal",
    label: "Written state complaints per 10,000 students served",
    short: "Complaints per 10k",
    collection: "dispute-resolution",
    unit: "rate",
    denominator: PER_10K_SERVED,
    about:
      "Formal complaints families filed with the state. A high rate can mean more disagreement or simply that families know the process exists — it does not read cleanly as good or bad.",
    get: (p, y) => p.dispute?.byYear[y]?.writtenComplaintsPer10kServed ?? null,
  },
  {
    id: "due_process_per_10k_served",
    suppressionKey: "dueProcessComplaintsTotal",
    label: "Due-process complaints per 10,000 students served",
    short: "Due process per 10k",
    collection: "dispute-resolution",
    unit: "rate",
    denominator: PER_10K_SERVED,
    about:
      "Requests for a due-process hearing. Filing rates are heavily concentrated in a few states, so the distribution is very skewed.",
    get: (p, y) => p.dispute?.byYear[y]?.dueProcessComplaintsPer10kServed ?? null,
  },
  {
    id: "written_complaints_total",
    suppressionKey: "writtenComplaintsTotal",
    label: "Written state complaints",
    short: "Complaints",
    collection: "dispute-resolution",
    unit: "count",
    about: "Count of written, signed complaints filed with the state education agency.",
    get: (p, y) => p.dispute?.byYear[y]?.writtenComplaintsTotal ?? null,
  },
];

export const METRICS_BY_ID: Record<string, MetricDef> = Object.fromEntries(METRICS.map((m) => [m.id, m]));

/** The metric each profile card leads with, for its "Compare" deep link. */
export const HEADLINE_METRIC_BY_COLLECTION: Record<string, string> = {
  "child-count-environments": "identification_rate",
  exiting: "graduation_rate",
  discipline: "removals_per_1000_served",
  personnel: "students_per_sped_teacher",
  "dispute-resolution": "complaints_per_10k_served",
};
