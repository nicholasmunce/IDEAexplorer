/** Shapes emitted by ingest/derive/profile.ts and ingest/run618.ts. */

export interface StateRef {
  fips: string;
  usps: string;
  name: string;
}

export interface YearValue {
  year: number;
  value: number | null;
}

export interface ChildCountSection {
  latestYear: number;
  years: number[];
  totalServed: number | null;
  byCategory: { disability: string; value: number }[];
  byEnvironment: { environment: string; value: number; share: number | null }[];
  totalServedByYear: YearValue[];
}

export interface ExitingSection {
  latestYear: number;
  years: number[];
  denominator: string;
  totalLeavers: number | null;
  graduationRateRegular: number | null;
  dropoutRate: number | null;
  byReason: { reason: string; value: number | null; share: number | null }[];
  graduationRateByYear: { year: number; rate: number | null }[];
}

export interface DisciplineSection {
  latestYear: number;
  years: number[];
  removalsTotal: number | null;
  ossMoreThan10Days: number | null;
  ossTenDaysOrLess: number | null;
  removalsTotalByYear: YearValue[];
}

export interface PersonnelSection {
  latestYear: number;
  years: number[];
  totalFte: number | null;
  specialEducationTeachers: number | null;
  paraprofessionals: number | null;
  byType: { type: string; fte: number }[];
}

export interface DisputeSection {
  latestYear: number;
  years: number[];
  writtenComplaintsTotal: number | null;
  mediationsHeldTotal: number | null;
  dueProcessComplaintsTotal: number | null;
  dueProcessHearingsTotal: number | null;
}

export interface Profile {
  state: StateRef;
  generatedAt: string;
  collections: Record<string, { years: number[]; latestYear: number }>;
  childCount: ChildCountSection | null;
  exiting: ExitingSection | null;
  discipline: DisciplineSection | null;
  personnel: PersonnelSection | null;
  dispute: DisputeSection | null;
}

export interface Manifest {
  generatedAt: string;
  source: string;
  yearsRequested: { from: number; to: number | null };
  collections: { id: string; label: string; about: string; years: number[]; packageId: string }[];
  states: StateRef[];
  national: { fips: string; name: string };
}
