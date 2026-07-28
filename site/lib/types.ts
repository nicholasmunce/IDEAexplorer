/** Shapes emitted by ingest/derive/{profile,series}.ts and ingest/run618.ts. */

export interface StateRef {
  fips: string;
  usps: string;
  name: string;
}

/** A collection's data: which years exist, and one entry per year. */
export interface Section<Y> {
  latestYear: number;
  years: number[];
  byYear: Record<number, Y>;
}

export interface ChildCountYear {
  totalServed: number | null;
  byCategory: { disability: string; value: number; share: number | null }[];
  byEnvironment: { environment: string; value: number; share: number | null }[];
  /** Total public-school enrollment (CCD), the identification-rate denominator. */
  enrollment: number | null;
  /** CCD vintage the enrollment came from — lags the IDEA year when unpublished. */
  enrollmentYear: number | null;
  identificationRate: number | null;
  /** Field names OSEP withheld for privacy — null here means "hidden", not "zero". */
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

export interface Manifest {
  generatedAt: string;
  source: string;
  yearsRequested: { from: number; to: number | null };
  collections: { id: string; label: string; about: string; years: number[]; packageId: string }[];
  states: StateRef[];
  national: { fips: string; name: string };
  enrollment?: { source: string; years: { ideaYear: number; ccdYear: number }[] };
}

// ---------------------------------------------------------------------------
// The comparison cube (data/618/derived/series.json)
// ---------------------------------------------------------------------------

export type MetricUnit = "count" | "percent" | "rate" | "ratio";

export interface MetricDef {
  id: string;
  label: string;
  short: string;
  collection: string;
  unit: MetricUnit;
  /** Human phrase naming the denominator, e.g. "per 1,000 students served". */
  denominator?: string;
  /** Only set where the direction is uncontroversial; absent means no valence. */
  higherIsBetter?: boolean;
  about: string;
  suppressionKey?: string;
}

export interface Series {
  generatedAt: string;
  /** Ascending; every value array is indexed by position in this list. */
  years: number[];
  jurisdictions: StateRef[];
  metrics: MetricDef[];
  collectionYears: Record<string, number[]>;
  /** metricId -> fips -> value per year. */
  values: Record<string, Record<string, (number | null)[]>>;
  /** metricId -> fips -> year indices withheld for privacy (not merely absent). */
  suppressed: Record<string, Record<string, number[]>>;
}
