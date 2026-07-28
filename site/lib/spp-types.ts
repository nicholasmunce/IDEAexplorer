/**
 * Shapes emitted by ingest/derive/sppapr.ts into data/sppapr/derived/.
 * Kept in step with that module by hand — the ingest side has no build step the
 * site can import from.
 */

export type Direction = "higher" | "lower";
export type Comparability = "federal" | "mixed" | "state-defined";
export type Cycle = "2013-2019" | "2020-2025";
export type MetSource = "reported" | "not-applicable" | "computed" | null;

export interface GroupMeta {
  key: string;
  label: string;
  longLabel: string | null;
  direction: Direction;
}

export interface IndicatorMeta {
  id: string;
  title: string;
  short: string;
  kind: "results" | "compliance" | null;
  direction: Direction;
  comparability: Comparability;
  note: string;
  groups: GroupMeta[];
  primaryGroup: string;
  ffys: number[];
  seriesStartsAt?: number;
}

export interface Point {
  ffy: number;
  target: number | null;
  comparator: string | null;
  actual: number | null;
  actualRaw?: string | null;
  met: boolean | null;
  metSource: MetSource;
  slippage?: boolean | null;
  numerator?: number | null;
  denominator?: number | null;
  from: number;
  cycle: Cycle;
}

export interface LeanPoint {
  ffy: number;
  actual: number | null;
  target: number | null;
  met: boolean | null;
  metSource: MetSource;
  cycle: Cycle;
}

export interface Series {
  indicator: string;
  group: string;
  points: Point[];
}

export interface DeterminationRow {
  ffy: number;
  determination: string | null;
  rdaPercentage: number | null;
  resultsScore: number | null;
  complianceScore: number | null;
  timelyAccurateScore: number | null;
}

export interface EntityRef {
  code: string;
  name: string;
  fips: string | null;
  isState: boolean;
}

export interface StateFile {
  entity: EntityRef;
  generatedAt: string;
  reportFfys: number[];
  determinations: DeterminationRow[];
  series: Series[];
  futureTargets: { indicator: string; group: string; ffy: number; target: number | null }[];
}

export interface IndicatorRow {
  code: string;
  group: string;
  points: LeanPoint[];
}

export interface BenchmarkPoint {
  ffy: number;
  group: string;
  median: number | null;
  reporting: number;
  met: number;
}

export interface IndicatorFile {
  indicator: IndicatorMeta;
  generatedAt: string;
  rows: IndicatorRow[];
  benchmarks: BenchmarkPoint[];
}

export interface SppIndexFile {
  generatedAt: string;
  source: string;
  part: "B";
  reportFfys: number[];
  seriesFfys: number[];
  entities: EntityRef[];
  indicators: IndicatorMeta[];
  determinations: { code: string; ffy: number; determination: string | null; rdaPercentage: number | null }[];
}
