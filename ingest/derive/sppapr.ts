/**
 * Build the web-ready view of the SPP/APR corpus.
 *
 * The parsed reports in `data/sppapr/<ffy>/<CODE>.json` are faithful to the
 * source documents, which makes them verbose and awkward to compare: each
 * report restates five prior years of history, sub-measures are labelled with
 * whole sentences, and the same fact appears in several tables. This module
 * turns the corpus into two orthogonal slices of one cube so the static site
 * can answer any of the four comparison questions with a single file:
 *
 *   (entity, ffy, indicator, group) → { target, actual, met? }
 *
 *   states/<CODE>.json      one entity, every indicator × every FFY
 *   indicators/<ID>.json    one indicator, every entity × every FFY
 *
 * Everything is defensive: a missing indicator, year, or table yields fewer
 * points, never an error.
 */

import type { SppAprReport, SppIndicator, ValueCell } from "../sources/sppapr.ts";

// ---------------------------------------------------------------------------
// Output model
// ---------------------------------------------------------------------------

export type Direction = "higher" | "lower";

/**
 * How far a cross-state comparison of this indicator can be trusted.
 * - `federal`       one federal definition, one federal data source (IDEA 618 /
 *                   EDFacts). Levels are comparable between states.
 * - `mixed`         federally framed, but states supply a definition detail
 *                   (their own ESEA graduation rate, their own evaluation
 *                   timeline). Broadly comparable; read differences carefully.
 * - `state-defined` each state picks the instrument, threshold, or target
 *                   population. Levels are NOT comparable between states —
 *                   only each state's own trend against its own target is.
 */
export type Comparability = "federal" | "mixed" | "state-defined";

export interface GroupMeta {
  /** Stable key used to join history rows to measure rows ("A", "A1", "Reading Grade 4", "_"). */
  key: string;
  /** Short label for chart rows. */
  label: string;
  /** Full label as printed in the report, when one was found. */
  longLabel: string | null;
  direction: Direction;
}

export interface IndicatorMeta {
  /** "1".."18", with letter parts "3A".."3D", "4A", "4B". */
  id: string;
  title: string;
  /** Compact label for dense UI (tabs, heatmap rows). */
  short: string;
  kind: "results" | "compliance" | null;
  /** What "good" looks like for the headline group. */
  direction: Direction;
  comparability: Comparability;
  /** Why the comparability call was made — shown to the reader, not just kept in code. */
  note: string;
  groups: GroupMeta[];
  /** Group used when a view needs one number per state-year. */
  primaryGroup: string;
  /** FFYs this indicator actually has points for. */
  ffys: number[];
  /** Set when the indicator's definition changed and earlier years were dropped. */
  seriesStartsAt?: number;
}

export interface Point {
  ffy: number;
  target: number | null;
  comparator: string | null;
  actual: number | null;
  /** Source text when there is no number to show ("Not Valid and Reliable", "*"). */
  actualRaw?: string | null;
  /** true = met target, false = missed, null = no verdict. */
  met: boolean | null;
  /**
   * Where the verdict came from:
   * - `reported`       the state printed "Met target" / "Did not meet target".
   * - `not-applicable` the state printed "N/A" — chiefly FFY 2020, the
   *   rebaselining year, where target equals baseline and no verdict is owed.
   * - `computed`       no verdict was printed, so we compared actual to target.
   */
  metSource: MetSource;
  slippage?: boolean | null;
  numerator?: number | null;
  denominator?: number | null;
  /** FFY of the report this point's actual value was read from. */
  from: number;
  /** SPP/APR measurement cycle the point belongs to (definitions reset between cycles). */
  cycle: Cycle;
}

export type Cycle = "2013-2019" | "2020-2025";

export type MetSource = "reported" | "not-applicable" | "computed" | null;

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
  /** 50 states + DC. Territories, freely associated states, and BIE are false. */
  isState: boolean;
}

export interface StateFile {
  entity: EntityRef;
  generatedAt: string;
  /** FFYs for which this entity has a parsed report. */
  reportFfys: number[];
  determinations: DeterminationRow[];
  series: Series[];
  /** Future targets the latest report commits to, by indicator+group. */
  futureTargets: { indicator: string; group: string; ffy: number; target: number | null }[];
}

/**
 * A point as carried in the cross-state files. Comparing states needs only the
 * value, its target, and the verdict; the per-state files keep the full detail
 * (numerator, denominator, source year), so dropping it here keeps each
 * indicator page's embedded payload small.
 */
export interface LeanPoint {
  ffy: number;
  actual: number | null;
  target: number | null;
  met: boolean | null;
  metSource: MetSource;
  cycle: Cycle;
}

/** One entity's slice inside a cross-state indicator file. */
export interface IndicatorRow {
  code: string;
  group: string;
  points: LeanPoint[];
}

export interface BenchmarkPoint {
  ffy: number;
  group: string;
  /** Median actual across the 50 states + DC (territories excluded — tiny denominators skew them). */
  median: number | null;
  /** How many of those jurisdictions reported a number. */
  reporting: number;
  /** How many of the reporting jurisdictions met their own target. */
  met: number;
}

export interface IndicatorFile {
  indicator: IndicatorMeta;
  generatedAt: string;
  rows: IndicatorRow[];
  benchmarks: BenchmarkPoint[];
}

export interface IndexFile {
  generatedAt: string;
  source: string;
  part: "B";
  /** FFYs we hold reports for. */
  reportFfys: number[];
  /** FFYs any series covers (deeper than reportFfys — reports restate 5 prior years). */
  seriesFfys: number[];
  entities: EntityRef[];
  indicators: IndicatorMeta[];
  determinations: { code: string; ffy: number; determination: string | null; rdaPercentage: number | null }[];
}

// ---------------------------------------------------------------------------
// Indicator catalog
//
// Titles come from the documents; the editorial fields (short label, direction,
// comparability) are ours. Direction is cross-checked against the comparators
// the states actually printed — see `checkDirections`.
// ---------------------------------------------------------------------------

interface CatalogEntry {
  short: string;
  direction: Direction;
  comparability: Comparability;
  note: string;
  groups?: Record<string, string>;
  primaryGroup?: string;
  /** Drop points before this FFY — the indicator meant something else earlier. */
  seriesStartsAt?: number;
}

const CATALOG: Record<string, CatalogEntry> = {
  "1": {
    short: "Graduation",
    direction: "higher",
    comparability: "mixed",
    note: "Each state reports its own ESEA four-year adjusted-cohort graduation rate for students with IEPs, so cohort and diploma rules differ somewhat between states.",
  },
  "2": {
    short: "Dropout",
    direction: "lower",
    comparability: "mixed",
    note: "Uses each state's own ESEA dropout definition; what counts as a dropout differs somewhat between states.",
  },
  "3A": {
    short: "Assessment participation",
    direction: "higher",
    comparability: "mixed",
    note: "Participation is measured against each state's own assessment system, but the measure (share of children with IEPs tested) is close to comparable.",
    primaryGroup: "Reading Grade 4",
    seriesStartsAt: 2020,
  },
  "3B": {
    short: "Proficiency (grade level)",
    direction: "higher",
    comparability: "state-defined",
    note: "Every state uses its own tests and its own cut scores, so proficiency levels cannot be compared between states. Compare each state to its own target instead.",
    primaryGroup: "Reading Grade 4",
    seriesStartsAt: 2020,
  },
  "3C": {
    short: "Proficiency (alternate)",
    direction: "higher",
    comparability: "state-defined",
    note: "Alternate assessments and achievement standards are set by each state; levels are not comparable between states.",
    primaryGroup: "Reading Grade 4",
    seriesStartsAt: 2020,
  },
  "3D": {
    short: "Proficiency gap",
    direction: "lower",
    comparability: "state-defined",
    note: "A gap between two state-specific rates. The gap is more comparable than the rates themselves, but still rests on each state's own test.",
    primaryGroup: "Reading Grade 4",
    seriesStartsAt: 2020,
  },
  "4A": {
    short: "Suspension/expulsion",
    direction: "lower",
    comparability: "state-defined",
    note: "The share of districts with a 'significant discrepancy' in long suspensions — but each state sets its own discrepancy threshold and minimum district size, so a low number can mean a lenient threshold rather than less exclusion.",
  },
  "4B": {
    short: "Suspension/expulsion by race",
    direction: "lower",
    comparability: "state-defined",
    note: "Same state-set threshold caveat as 4A, applied to racial/ethnic disparities plus a policy-compliance review.",
  },
  "5": {
    short: "Educational settings (5–21)",
    direction: "higher",
    comparability: "federal",
    note: "Computed from the federal IDEA Section 618 child count and educational environments collection. The setting categories are federally defined, so states are directly comparable.",
    groups: {
      A: "In regular class ≥80% of day",
      B: "In regular class <40% of day",
      C: "Separate school, residential, or homebound",
    },
    primaryGroup: "A",
  },
  "6": {
    short: "Preschool settings (3–5)",
    direction: "higher",
    comparability: "federal",
    note: "From the same federal IDEA Section 618 collection, for children ages 3–5. Federally defined categories, so states are directly comparable.",
    groups: {
      A: "Regular early childhood program",
      B: "Separate special education class or school",
      C: "Home",
    },
    primaryGroup: "A",
  },
  "7": {
    short: "Preschool outcomes",
    direction: "higher",
    comparability: "state-defined",
    note: "States use different assessment tools inside the Child Outcomes Summary process, so outcome percentages reflect the instrument as much as the children.",
    groups: {
      A1: "Social-emotional: greater growth",
      A2: "Social-emotional: at age expectations",
      B1: "Knowledge and skills: greater growth",
      B2: "Knowledge and skills: at age expectations",
      C1: "Actions to meet needs: greater growth",
      C2: "Actions to meet needs: at age expectations",
    },
    primaryGroup: "A1",
  },
  "8": {
    short: "Parent involvement",
    direction: "higher",
    comparability: "state-defined",
    note: "Each state writes its own parent survey, samples differently, and gets very different response rates. Levels are not comparable between states.",
  },
  "9": {
    short: "Disproportionate representation",
    direction: "lower",
    comparability: "state-defined",
    note: "The share of districts with disproportionate representation caused by inappropriate identification. Each state sets its own methodology, minimum size, and threshold, so 0% can reflect a permissive method rather than an equitable system.",
  },
  "10": {
    short: "Disproportionality by category",
    direction: "lower",
    comparability: "state-defined",
    note: "Same state-set methodology caveat as indicator 9, applied to specific disability categories.",
  },
  "11": {
    short: "Child find (60-day timeline)",
    direction: "higher",
    comparability: "mixed",
    note: "Percent of children evaluated within 60 days — or within the state's own timeline where it has established one. A federal compliance indicator with a 100% target.",
  },
  "12": {
    short: "Part C to Part B transition",
    direction: "higher",
    comparability: "federal",
    note: "Federally defined compliance measure with a 100% target: an IEP in place by the child's third birthday. Comparable between states.",
  },
  "13": {
    short: "Secondary transition plans",
    direction: "higher",
    comparability: "federal",
    note: "Federally defined compliance measure with a 100% target: IEPs containing coordinated, measurable transition goals and services. Comparable between states.",
  },
  "14": {
    short: "Post-school outcomes",
    direction: "higher",
    comparability: "state-defined",
    note: "Built from state-run surveys of school leavers. Response rates and survey methods differ substantially, so levels are not comparable between states.",
    groups: {
      A: "Enrolled in higher education",
      B: "Higher education or competitively employed",
      C: "Any postsecondary education or employment",
    },
    primaryGroup: "C",
  },
  "15": {
    short: "Resolution sessions",
    direction: "higher",
    comparability: "federal",
    note: "From the federal IDEA Section 618 dispute resolution collection. Comparable between states, though small states have very small denominators.",
  },
  "16": {
    short: "Mediation agreements",
    direction: "higher",
    comparability: "federal",
    note: "From the federal IDEA Section 618 dispute resolution collection. Comparable between states, though small states have very small denominators.",
  },
  "17": {
    short: "State improvement plan (SSIP)",
    direction: "higher",
    comparability: "state-defined",
    note: "Each state chooses its own State-identified Measurable Result, so this number measures a different thing in every state and must never be ranked across states.",
  },
  "18": {
    short: "General supervision",
    direction: "higher",
    comparability: "federal",
    note: "Federally defined compliance indicator introduced in FFY 2023.",
  },
};

/**
 * FFY 2020 opened a new SPP/APR measurement cycle: states set fresh baselines
 * and targets, and OSEP reassigned indicator 3's sub-parts (FFY 2019's 3B was
 * *participation*; from FFY 2020 3B is *proficiency*). Points carry their cycle
 * so the UI can show the break instead of drawing a misleading straight line.
 */
export const CYCLE_BREAK_FFY = 2020;
const cycleOf = (ffy: number): Cycle => (ffy < CYCLE_BREAK_FFY ? "2013-2019" : "2020-2025");

// ---------------------------------------------------------------------------
// Group keys
// ---------------------------------------------------------------------------

/**
 * History rows label sub-measures tersely ("A", "A1"); measure rows label the
 * same sub-measure with a whole sentence ("A. Number of children with IEPs
 * aged 5 ... 80% or more of the day"). Reduce both to the same key so the two
 * tables join.
 */
const LEADING_PART = /^([A-C][1-9]?)(?:[.:)\s]|—|-|$)/;

function leadingPart(raw: string | null): string | null {
  if (!raw) return null;
  const m = LEADING_PART.exec(raw.trim());
  return m ? m[1]! : null;
}

const GRADE_LABEL: Record<string, string> = { A: "Grade 4", B: "Grade 8", C: "High school" };

/**
 * Indicator 3 is reported twice over — once for reading, once for math — with
 * the grade carried in the row label, so its key needs both axes.
 */
function groupKeyFor(indicatorId: string, section: string | null, rawGroup: string | null): string {
  const part = leadingPart(rawGroup);
  if (indicatorId.startsWith("3")) {
    const subject = /reading/i.test(section ?? "") ? "Reading" : /math/i.test(section ?? "") ? "Math" : null;
    if (subject && part) return `${subject} ${GRADE_LABEL[part] ?? part}`;
    if (subject) return subject;
  }
  return part ?? "_";
}

/** Targets tables for indicator 3 label rows "Reading — A — Grade 4". */
function targetGroupKey(indicatorId: string, rawGroup: string | null): string {
  if (!indicatorId.startsWith("3")) return leadingPart(rawGroup) ?? "_";
  const raw = rawGroup ?? "";
  const subject = /reading/i.test(raw) ? "Reading" : /math/i.test(raw) ? "Math" : null;
  const m = /\b([A-C])\b/.exec(raw.replace(/^\s*(reading|math)\s*/i, ""));
  const part = m ? m[1]! : null;
  if (subject && part) return `${subject} ${GRADE_LABEL[part] ?? part}`;
  return subject ?? "_";
}

// ---------------------------------------------------------------------------
// Point assembly
// ---------------------------------------------------------------------------

const val = (c: ValueCell | null | undefined): number | null => (c && c.value != null ? c.value : null);
const rawOf = (c: ValueCell | null | undefined): string | null => (c && c.raw ? c.raw : null);

/**
 * Every SPP/APR indicator is reported as a percentage, so anything outside
 * ±100 is a misread cell — in practice a numerator that landed in the value
 * column. Reject the number but keep the source text, so the value shows up as
 * unavailable rather than silently wrecking a chart's scale.
 */
const pctVal = (c: ValueCell | null | undefined): number | null => {
  const v = val(c);
  return v != null && Math.abs(v) <= 100 ? v : null;
};

/**
 * Read the status a state printed for one measure row. "N/A" is a real answer,
 * not a missing one: in the rebaselining year the target equals the baseline
 * and no verdict is owed, so we must not invent one by comparing the two.
 */
function classifyStatus(status: string | null): { met: boolean | null; source: MetSource } {
  if (!status) return { met: null, source: null };
  const s = status.trim().toLowerCase();
  if (/^n\.?\/?a\.?$/.test(s) || s.includes("not applicable")) return { met: null, source: "not-applicable" };
  if (s.includes("did not meet") || s.includes("not met")) return { met: false, source: "reported" };
  if (s.includes("met")) return { met: true, source: "reported" };
  return { met: null, source: null };
}

/** Did `actual` satisfy `target`, given which way is good? Ties count as met. */
function computeMet(actual: number | null, target: number | null, comparator: string | null, dir: Direction): boolean | null {
  if (actual == null || target == null) return null;
  const EPS = 1e-9;
  const wantHigher = comparator === ">=" ? true : comparator === "<=" ? false : dir === "higher";
  return wantHigher ? actual >= target - EPS : actual <= target + EPS;
}

type PointDraft = Omit<Point, "cycle"> & { cycle?: Cycle };

/** Merge a newer contribution over an older one for the same (ffy, group). */
function mergePoint(prev: PointDraft | undefined, next: PointDraft): PointDraft {
  if (!prev) return next;
  const merged: PointDraft = {
    ...prev,
    ...next,
    // Keep detail the newer (history-derived) contribution doesn't carry.
    numerator: next.numerator ?? prev.numerator,
    denominator: next.denominator ?? prev.denominator,
    slippage: next.slippage ?? prev.slippage,
    target: next.target ?? prev.target,
    actual: next.actual ?? prev.actual,
    comparator: next.comparator ?? prev.comparator,
    actualRaw: next.actualRaw ?? prev.actualRaw,
  };
  // Whether a state met its target is printed in the report for its own year;
  // later reports restate only target and actual. Never let a verdict we
  // computed overwrite what the state published — they disagree on ties and on
  // indicators whose targets carry rules the tables don't show, and an explicit
  // "N/A" means no verdict is owed rather than one we may supply.
  const published = (s: MetSource) => s === "reported" || s === "not-applicable";
  if (published(prev.metSource) && !published(next.metSource)) {
    merged.met = prev.met;
    merged.metSource = prev.metSource;
  }
  return merged;
}

interface EntityBuild {
  /** indicator → groupKey → ffy → point */
  points: Map<string, Map<string, Map<number, PointDraft>>>;
  longLabels: Map<string, Map<string, string>>;
  futureTargets: { indicator: string; group: string; ffy: number; target: number | null }[];
  determinations: DeterminationRow[];
  reportFfys: number[];
  indicatorTitles: Map<string, string>;
  indicatorKinds: Map<string, "results" | "compliance" | null>;
}

function emptyBuild(): EntityBuild {
  return {
    points: new Map(),
    longLabels: new Map(),
    futureTargets: [],
    determinations: [],
    reportFfys: [],
    indicatorTitles: new Map(),
    indicatorKinds: new Map(),
  };
}

function put(build: EntityBuild, indicator: string, group: string, draft: PointDraft): void {
  let byGroup = build.points.get(indicator);
  if (!byGroup) build.points.set(indicator, (byGroup = new Map()));
  let byFfy = byGroup.get(group);
  if (!byFfy) byGroup.set(group, (byFfy = new Map()));
  byFfy.set(draft.ffy, mergePoint(byFfy.get(draft.ffy), draft));
}

function noteLongLabel(build: EntityBuild, indicator: string, group: string, label: string | null): void {
  if (!label || group === "_") return;
  const clean = label.replace(/\s+/g, " ").trim();
  if (clean.length < 4) return;
  let m = build.longLabels.get(indicator);
  if (!m) build.longLabels.set(indicator, (m = new Map()));
  const prev = m.get(group);
  // Prefer the most descriptive rendering we have seen.
  if (!prev || clean.length > prev.length) m.set(group, clean);
}

function absorbIndicator(build: EntityBuild, ind: SppIndicator, reportFfy: number, indicatorDir: Direction): void {
  build.indicatorTitles.set(ind.id, ind.title);
  build.indicatorKinds.set(ind.id, ind.kind);

  // Sub-measures of one indicator can point opposite ways (5A up is good, 5B
  // down is good), so "met" must be judged per group, not per indicator.
  const dirFor = (group: string): Direction => groupDirection(ind.id, group, indicatorDir);

  // Prior years, as restated by this report.
  for (const h of ind.history) {
    const group = groupKeyFor(ind.id, null, h.group);
    const dir = dirFor(group);
    const hActual = pctVal(h.actual);
    const hTarget = pctVal(h.target);
    put(build, ind.id, group, {
      ffy: h.ffy,
      target: hTarget,
      comparator: h.comparator,
      actual: hActual,
      actualRaw: hActual == null ? rawOf(h.actual) : null,
      met: computeMet(hActual, hTarget, h.comparator, dir),
      metSource: hActual != null && hTarget != null ? "computed" : null,
      slippage: null,
      numerator: null,
      denominator: null,
      from: reportFfy,
    });
  }

  // The report's own year, with the detail only the measure rows carry.
  for (const m of ind.measures) {
    const group = groupKeyFor(ind.id, m.section, m.group);
    noteLongLabel(build, ind.id, group, m.group);
    const status = classifyStatus(m.status);
    const actual = pctVal(m.actual);
    const target = pctVal(m.target);
    const computed = status.source ? null : computeMet(actual, target, null, dirFor(group));
    put(build, ind.id, group, {
      ffy: reportFfy,
      target,
      comparator: null,
      actual,
      actualRaw: actual == null ? rawOf(m.actual) : null,
      met: status.source ? status.met : computed,
      metSource: status.source ?? (computed != null ? "computed" : null),
      slippage: m.slippage ? /(?<!no )slippage/i.test(m.slippage) : null,
      numerator: m.numerator,
      denominator: m.denominator,
      from: reportFfy,
    });
  }

  // Targets the state has committed to for years it has not yet reported.
  for (const t of ind.targets) {
    if (t.ffy <= reportFfy) continue;
    build.futureTargets.push({
      indicator: ind.id,
      group: targetGroupKey(ind.id, t.group),
      ffy: t.ffy,
      target: pctVal(t.target),
    });
  }
}

// ---------------------------------------------------------------------------
// Direction cross-check
// ---------------------------------------------------------------------------

/**
 * States print a comparator (">=", "<=") next to most targets. Tally them per
 * sub-measure — an indicator's parts can point opposite ways, so an
 * indicator-level tally would be meaningless — and report anywhere the catalog
 * disagrees with the documents, so a wrong editorial call surfaces at build
 * time instead of silently inverting a chart.
 */
export interface DirectionMismatch {
  id: string;
  group: string;
  catalog: Direction;
  observed: Direction;
  higher: number;
  lower: number;
}

export function checkDirections(reports: SppAprReport[]): DirectionMismatch[] {
  const tally = new Map<string, { higher: number; lower: number }>();
  const bump = (id: string, group: string, comparator: string | null) => {
    if (comparator !== ">=" && comparator !== "<=") return;
    const key = `${id}|${group}`;
    const t = tally.get(key) ?? { higher: 0, lower: 0 };
    if (comparator === ">=") t.higher++;
    else t.lower++;
    tally.set(key, t);
  };

  for (const r of reports) {
    for (const ind of r.indicators) {
      for (const h of ind.history) bump(ind.id, groupKeyFor(ind.id, null, h.group), h.comparator);
      for (const g of ind.targets) bump(ind.id, targetGroupKey(ind.id, g.group), g.comparator);
    }
  }

  const out: DirectionMismatch[] = [];
  for (const [key, t] of tally) {
    const [id, group] = key.split("|") as [string, string];
    if (t.higher === 0 && t.lower === 0) continue;
    const observed: Direction = t.higher >= t.lower ? "higher" : "lower";
    const catalog = groupDirection(id, group, CATALOG[id]?.direction ?? "higher");
    // A handful of states invert a target's comparator; only flag a clear majority.
    const dominant = Math.max(t.higher, t.lower) / (t.higher + t.lower);
    if (catalog !== observed && dominant >= 0.75) {
      out.push({ id, group, catalog, observed, higher: t.higher, lower: t.lower });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Derive
// ---------------------------------------------------------------------------

export interface DeriveInput {
  entities: EntityRef[];
  /** Parsed reports keyed by entity code, each an array over FFYs. */
  reports: Map<string, { ffy: number; report: SppAprReport }[]>;
  generatedAt?: string;
}

export interface DeriveOutput {
  index: IndexFile;
  states: Map<string, StateFile>;
  indicators: Map<string, IndicatorFile>;
}

const SOURCE = "OSEP SPP/APR and State Determination Letters (sites.ed.gov/idea/spp-apr-letters)";

const dirOf = (id: string): Direction => CATALOG[id]?.direction ?? "higher";

/** Median of the supplied numbers, or null when there are none. */
function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function deriveSppApr(input: DeriveInput): DeriveOutput {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const builds = new Map<string, EntityBuild>();

  for (const entity of input.entities) {
    const build = emptyBuild();
    builds.set(entity.code, build);
    // Ascending, so a later report's restatement wins over an earlier one.
    const reports = [...(input.reports.get(entity.code) ?? [])].sort((a, b) => a.ffy - b.ffy);
    for (const { ffy, report } of reports) {
      build.reportFfys.push(ffy);
      for (const ind of report.indicators) absorbIndicator(build, ind, ffy, dirOf(ind.id));
      const d = report.determination;
      if (d) {
        const score = (name: string) => d.scoring.find((s) => s.section.toLowerCase() === name)?.score ?? null;
        build.determinations.push({
          ffy,
          determination: d.determination,
          rdaPercentage: val(d.rdaPercentage),
          resultsScore: val(score("results")),
          complianceScore: val(score("compliance")),
          timelyAccurateScore: val(d.timelyAccurateScore),
        });
      }
    }
  }

  // ---- catalog -----------------------------------------------------------
  const allIds = new Set<string>();
  for (const b of builds.values()) for (const id of b.points.keys()) allIds.add(id);

  const indicatorMetas: IndicatorMeta[] = [...allIds]
    .sort(compareIndicatorIds)
    .map((id) => {
      const cat = CATALOG[id];
      const startsAt = cat?.seriesStartsAt;

      // Modal title across entities — individual reports occasionally differ.
      const titles = new Map<string, number>();
      const kinds = new Map<string, number>();
      const groupKeys = new Set<string>();
      const ffys = new Set<number>();
      const longLabels = new Map<string, string>();
      for (const b of builds.values()) {
        const t = b.indicatorTitles.get(id);
        if (t) titles.set(t, (titles.get(t) ?? 0) + 1);
        const k = b.indicatorKinds.get(id);
        if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1);
        for (const [g, byFfy] of b.points.get(id) ?? []) {
          for (const ffy of byFfy.keys()) {
            if (startsAt != null && ffy < startsAt) continue;
            groupKeys.add(g);
            ffys.add(ffy);
          }
        }
        for (const [g, label] of b.longLabels.get(id) ?? []) {
          const prev = longLabels.get(g);
          if (!prev || label.length > prev.length) longLabels.set(g, label);
        }
      }
      const modal = <T,>(m: Map<T, number>): T | null =>
        [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      const groups: GroupMeta[] = [...groupKeys].sort(compareGroupKeys).map((key) => ({
        key,
        label: cat?.groups?.[key] ?? shortenGroupLabel(key, longLabels.get(key) ?? null),
        longLabel: longLabels.get(key) ?? null,
        // Sub-measures can point opposite ways (5A up is good, 5B down is good).
        direction: groupDirection(id, key, cat?.direction ?? "higher"),
      }));

      const primary = cat?.primaryGroup && groupKeys.has(cat.primaryGroup) ? cat.primaryGroup : groups[0]?.key ?? "_";

      const meta: IndicatorMeta = {
        id,
        title: modal(titles) ?? `Indicator ${id}`,
        short: cat?.short ?? `Indicator ${id}`,
        kind: modal(kinds),
        direction: cat?.direction ?? "higher",
        comparability: cat?.comparability ?? "state-defined",
        note: cat?.note ?? "No comparability review recorded for this indicator; compare states with care.",
        groups,
        primaryGroup: primary,
        ffys: [...ffys].sort((a, b) => a - b),
      };
      if (startsAt != null) meta.seriesStartsAt = startsAt;
      return meta;
    });

  const metaById = new Map(indicatorMetas.map((m) => [m.id, m]));

  // Reports restate targets for years not yet reported. Those belong in
  // `futureTargets`, not in the observed series, so cap the series here.
  let lastReportFfy = -Infinity;
  for (const b of builds.values()) for (const y of b.reportFfys) lastReportFfy = Math.max(lastReportFfy, y);

  // ---- per-entity files --------------------------------------------------
  const states = new Map<string, StateFile>();
  for (const entity of input.entities) {
    const b = builds.get(entity.code)!;
    const series: Series[] = [];
    for (const [indicator, byGroup] of b.points) {
      const startsAt = metaById.get(indicator)?.seriesStartsAt;
      for (const [group, byFfy] of byGroup) {
        const points = [...byFfy.values()]
          .filter((p) => startsAt == null || p.ffy >= startsAt)
          .filter((p) => p.ffy <= lastReportFfy)
          .filter((p) => p.actual != null || p.target != null || p.actualRaw)
          .sort((x, y) => x.ffy - y.ffy)
          .map(finalize);
        if (points.length) series.push({ indicator, group, points });
      }
    }
    series.sort((a, b2) => compareIndicatorIds(a.indicator, b2.indicator) || compareGroupKeys(a.group, b2.group));

    // Keep only the newest commitment per (indicator, group, ffy).
    const futures = new Map<string, { indicator: string; group: string; ffy: number; target: number | null }>();
    for (const t of b.futureTargets) futures.set(`${t.indicator}|${t.group}|${t.ffy}`, t);

    states.set(entity.code, {
      entity,
      generatedAt,
      reportFfys: b.reportFfys,
      determinations: b.determinations.sort((x, y) => x.ffy - y.ffy),
      series,
      futureTargets: [...futures.values()].sort(
        (x, y) => compareIndicatorIds(x.indicator, y.indicator) || compareGroupKeys(x.group, y.group) || x.ffy - y.ffy,
      ),
    });
  }

  // ---- per-indicator (cross-state) files ---------------------------------
  const indicators = new Map<string, IndicatorFile>();
  for (const meta of indicatorMetas) {
    const rows: IndicatorRow[] = [];
    for (const entity of input.entities) {
      for (const s of states.get(entity.code)!.series) {
        if (s.indicator !== meta.id) continue;
        rows.push({ code: entity.code, group: s.group, points: s.points.map(lean) });
      }
    }

    const stateCodes = new Set(input.entities.filter((e) => e.isState).map((e) => e.code));
    const benchmarks: BenchmarkPoint[] = [];
    for (const g of meta.groups) {
      for (const ffy of meta.ffys) {
        const vals: number[] = [];
        let met = 0;
        for (const row of rows) {
          if (row.group !== g.key || !stateCodes.has(row.code)) continue;
          const p = row.points.find((q) => q.ffy === ffy);
          if (!p || p.actual == null) continue;
          vals.push(p.actual);
          if (p.met) met++;
        }
        if (vals.length) benchmarks.push({ ffy, group: g.key, median: median(vals), reporting: vals.length, met });
      }
    }

    indicators.set(meta.id, { indicator: meta, generatedAt, rows, benchmarks });
  }

  const seriesFfys = new Set<number>();
  for (const f of states.values()) for (const s of f.series) for (const p of s.points) seriesFfys.add(p.ffy);
  const reportFfys = new Set<number>();
  for (const f of states.values()) for (const y of f.reportFfys) reportFfys.add(y);

  const determinations = [...states.values()].flatMap((f) =>
    f.determinations.map((d) => ({
      code: f.entity.code,
      ffy: d.ffy,
      determination: d.determination,
      rdaPercentage: d.rdaPercentage,
    })),
  );

  return {
    index: {
      generatedAt,
      source: SOURCE,
      part: "B",
      reportFfys: [...reportFfys].sort((a, b) => a - b),
      seriesFfys: [...seriesFfys].sort((a, b) => a - b),
      entities: input.entities,
      indicators: indicatorMetas,
      determinations,
    },
    states,
    indicators,
  };
}

const lean = (p: Point): LeanPoint => ({
  ffy: p.ffy,
  actual: p.actual,
  target: p.target,
  met: p.met,
  metSource: p.metSource,
  cycle: p.cycle,
});

function finalize(p: PointDraft): Point {
  const out: Point = {
    ffy: p.ffy,
    target: p.target,
    comparator: p.comparator,
    actual: p.actual,
    met: p.met,
    metSource: p.metSource,
    from: p.from,
    cycle: cycleOf(p.ffy),
  };
  if (p.actualRaw) out.actualRaw = p.actualRaw;
  if (p.slippage != null) out.slippage = p.slippage;
  if (p.numerator != null) out.numerator = p.numerator;
  if (p.denominator != null) out.denominator = p.denominator;
  return out;
}

/**
 * 5B ("in regular class <40% of day") is good when it falls, unlike 5A. A few
 * states split the parts further (A1/A2/A3), so key off the letter, not the
 * whole sub-measure key.
 */
function groupDirection(indicatorId: string, key: string, fallback: Direction): Direction {
  if (indicatorId === "5" || indicatorId === "6") {
    if (key === "_") return fallback;
    return key.startsWith("A") ? "higher" : "lower";
  }
  return fallback;
}

function shortenGroupLabel(key: string, long: string | null): string {
  if (key === "_") return "Overall";
  // Composite keys ("Reading Grade 4") already read as a label; only bare part
  // letters ("A", "B2") need the report's wording appended to mean anything.
  if (!/^[A-C][1-9]?$/.test(key)) return key;
  if (!long) return key;
  const stripped = long.replace(/^[A-C][12]?[.):]?\s*(—\s*)?/, "").replace(/\s*—\s*[\d.,]+%?.*$/, "");
  const clean = stripped.trim();
  if (!clean) return key;
  const short = clean.length > 72 ? clean.slice(0, 69).replace(/\s+\S*$/, "") + "…" : clean;
  return `${key}. ${short}`;
}

export function compareIndicatorIds(a: string, b: string): number {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  if (na !== nb) return na - nb;
  return a.localeCompare(b);
}

function compareGroupKeys(a: string, b: string): number {
  if (a === "_") return b === "_" ? 0 : -1;
  if (b === "_") return 1;
  return a.localeCompare(b, "en", { numeric: true });
}
