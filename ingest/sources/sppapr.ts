/**
 * SPP/APR (State Performance Plan / Annual Performance Report) parser.
 *
 * Every state must submit an SPP/APR to OSEP each February covering the 18
 * Part B indicators (graduation, dropout, assessment, discipline, LRE,
 * preschool, parent involvement, disproportionality, child find, transition,
 * dispute resolution, SSIP, general supervision). OSEP generates every state's
 * report from the same EMAPS reporting tool, and publishes them all at
 * https://sites.ed.gov/idea/spp-apr-letters as .docx — so one parser covers
 * every state. (States also post PDF exports of the identical document; the
 * .docx twin is the reliable parse target.)
 *
 * Input: the block stream from lib/docx.ts. Output: a typed SppAprReport —
 * per-indicator baselines, historical target/actual series, current targets,
 * current-year measures (numerator/denominator/value/target/status/slippage),
 * every table preserved raw, plus the determination enclosures (RDA matrix,
 * results & compliance matrices, data rubric).
 */

import type { DocxBlock } from "../lib/docx.ts";

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

/** A cell that may be a percent ("57.76%"), count ("3,751"), or text/blank. */
export interface ValueCell {
  raw: string;
  /** Numeric interpretation: percents as 57.76, counts as 3751; null if not numeric. */
  value: number | null;
}

export interface BaselineEntry {
  /** Sub-measure label when the indicator has parts ("A", "Reading — Grade 4"); null for single-measure indicators. */
  group: string | null;
  year: number | null;
  data: ValueCell;
}

export interface HistoryEntry {
  group: string | null;
  ffy: number;
  target: ValueCell | null;
  /** ">=" / "<=" when the target row states a direction. */
  comparator: string | null;
  actual: ValueCell | null;
}

export interface TargetEntry {
  group: string | null;
  ffy: number;
  comparator: string | null;
  target: ValueCell;
}

/** One row of a current-year "FFY XXXX SPP/APR Data" table. */
export interface Measure {
  /** Which SPP/APR Data table the row came from (e.g. "FFY 2023 SPP/APR Data: Reading Assessment"). */
  section: string;
  /** Row label(s), joined ("A — Grade 4"); null when the table has a single unlabeled row. */
  group: string | null;
  numerator: number | null;
  denominator: number | null;
  /** Prior-year value ("FFY 2022 Data" column). */
  prior: ValueCell | null;
  target: ValueCell | null;
  /** Reported current-year value ("FFY 2023 Data" column). */
  actual: ValueCell | null;
  status: string | null;
  slippage: string | null;
}

export interface RawTable {
  /** Nearest preceding short paragraph — the table's de-facto caption. */
  section: string;
  rows: string[][];
}

export interface SppIndicator {
  /** "1".."18", with letter parts: "3A".."3D", "4A", "4B". */
  id: string;
  title: string;
  monitoringPriority: string | null;
  kind: "results" | "compliance" | null;
  baseline: BaselineEntry[];
  history: HistoryEntry[];
  targets: TargetEntry[];
  measures: Measure[];
  tables: RawTable[];
}

export interface ComplianceMatrixRow {
  /** Indicator id when the row names one ("4B", "9", ...); null for rows like "Timely State Complaint Decisions". */
  indicator: string | null;
  label: string;
  performance: ValueCell | null;
  fullCorrection: string | null;
  score: number | null;
}

export interface ResultsMatrixRow {
  element: string;
  grade: string | null;
  performance: ValueCell | null;
  score: number | null;
}

export interface Determination {
  /** "Meets Requirements" | "Needs Assistance" | "Needs Intervention" | "Needs Substantial Intervention". */
  determination: string | null;
  rdaPercentage: ValueCell | null;
  scoring: { section: string; pointsAvailable: number | null; pointsEarned: number | null; score: ValueCell | null }[];
  resultsMatrix: ResultsMatrixRow[];
  complianceMatrix: ComplianceMatrixRow[];
  /** "Timely and Accurate State-Reported Data" score from the Data Rubric's Indicator Calculation. */
  timelyAccurateScore: ValueCell | null;
  tables: RawTable[];
}

export interface SppAprReport {
  /** FFY the report covers (e.g. 2023 for the Feb-2025 submission). */
  ffy: number;
  part: "B";
  /** State name as printed on the title page, when found. */
  stateName: string | null;
  /** EMAPS submission timestamp from the Certification section, when found. */
  submittedOn: string | null;
  indicators: SppIndicator[];
  determination: Determination | null;
}

// ---------------------------------------------------------------------------
// Cell / number helpers
// ---------------------------------------------------------------------------

function cell(raw: string): ValueCell {
  const s = raw.trim();
  let value: number | null = null;
  const pct = /^(-?[\d,]+(?:\.\d+)?)\s*%$/.exec(s);
  const num = /^-?[\d,]+(?:\.\d+)?$/.test(s);
  if (pct) value = Number(pct[1]!.replace(/,/g, ""));
  else if (num) value = Number(s.replace(/,/g, ""));
  return { raw: s, value: Number.isFinite(value as number) ? value : null };
}

function count(raw: string | undefined): number | null {
  if (raw == null) return null;
  const s = raw.trim().replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

function comparatorOf(s: string): string | null {
  if (s.includes(">=")) return ">=";
  if (s.includes("<=")) return "<=";
  return null;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const isYear = (s: string) => /^(19|20)\d{2}$/.test(s.trim());

// ---------------------------------------------------------------------------
// Section splitting
// ---------------------------------------------------------------------------

const INDICATOR_HEADING = /^Indicator (\d+[A-D]?)\s*:\s*(.+)$/;

interface Section {
  kind: "intro" | "indicator" | "certification" | "determination" | "front";
  id?: string;
  title?: string;
  blocks: DocxBlock[];
}

function splitSections(blocks: DocxBlock[]): Section[] {
  const sections: Section[] = [{ kind: "front", blocks: [] }];
  for (const b of blocks) {
    // FFY 2022+ exports use Heading2 for top sections; older vintages Heading1
    // (with Heading2 as sub-headings like "1 - Indicator Data"). Split only on
    // heading text that names a known top-level section, whatever the level.
    if (b.type === "p" && (b.style === "Heading2" || b.style === "Heading1")) {
      const t = norm(b.text);
      const ind = INDICATOR_HEADING.exec(t);
      if (ind) {
        sections.push({ kind: "indicator", id: ind[1]!, title: norm(ind[2]!), blocks: [] });
        continue;
      }
      if (/^Introduction$/i.test(t)) {
        sections.push({ kind: "intro", blocks: [] });
        continue;
      }
      if (/^Certification$/i.test(t)) {
        sections.push({ kind: "certification", blocks: [] });
        continue;
      }
      if (/^Determination Enclosures$/i.test(t)) {
        sections.push({ kind: "determination", blocks: [] });
        continue;
      }
    }
    sections[sections.length - 1]!.blocks.push(b);
  }
  return sections;
}

/**
 * Walk a section's blocks yielding each table with its "caption": the nearest
 * preceding short paragraph (sub-headings like "Historical Data", "Targets",
 * "FFY 2023 SPP/APR Data: Reading Assessment").
 */
function* tablesWithCaptions(blocks: DocxBlock[]): Generator<{ caption: string; rows: string[][] }> {
  let caption = "";
  for (const b of blocks) {
    if (b.type === "p") {
      const t = norm(b.text);
      if (t && t.length <= 120) caption = t;
    } else if (b.rows.length) {
      yield { caption, rows: b.rows };
    }
  }
}

// ---------------------------------------------------------------------------
// Indicator parsing
// ---------------------------------------------------------------------------

/** Historical table, single-measure shape: ["FFY", ...years] + Target/Data rows. */
function parseFfyMatrix(rows: string[][], out: { history: HistoryEntry[]; targets: TargetEntry[] }, asTargets: boolean) {
  const header = rows[0]!;
  const years = header.slice(1).map((h) => (isYear(h) ? Number(h.trim()) : null));
  const targetRows = rows.slice(1).filter((r) => /^Target/i.test(r[0] ?? ""));
  const dataRow = rows.slice(1).find((r) => /^Data/i.test(r[0] ?? ""));
  for (const tr of targetRows) {
    // Row label may carry a part and direction: "Target", "Target >=", "Target A >=".
    const label = norm(tr[0]!);
    const group = /Target\s+([A-Z])\b/.exec(label)?.[1] ?? null;
    const comparator = comparatorOf(label);
    years.forEach((year, i) => {
      if (year == null) return;
      const target = cell(tr[i + 1] ?? "");
      if (asTargets) {
        if (target.raw) out.targets.push({ group, ffy: year, comparator, target });
      } else {
        const actual = dataRow ? cell(dataRow[i + 1] ?? "") : null;
        out.history.push({ group, ffy: year, target: target.raw ? target : null, comparator, actual: actual?.raw ? actual : null });
      }
    });
  }
  // History table with a Data row but no Target rows (rare; keep the actuals).
  if (!asTargets && targetRows.length === 0 && dataRow) {
    years.forEach((year, i) => {
      if (year == null) return;
      const actual = cell(dataRow[i + 1] ?? "");
      if (actual.raw) out.history.push({ group: null, ffy: year, target: null, comparator: null, actual });
    });
  }
}

/** Historical table, multi-part shape: ["Part","Baseline","FFY",...years] with Target/Data row pairs per part. */
function parsePartedHistory(rows: string[][], indicator: SppIndicator) {
  const header = rows[0]!;
  const ffyCol = header.findIndex((h) => norm(h) === "FFY");
  const years = header.slice(ffyCol + 1).map((h) => (isYear(h) ? Number(h.trim()) : null));
  const baselineCol = header.findIndex((h) => /Baseline/i.test(h));
  let pending: { part: string; comparator: string | null; targets: ValueCell[]; baselineYear: number | null } | null = null;
  for (const r of rows.slice(1)) {
    const part = norm(r[0] ?? "");
    const kind = norm(r[ffyCol] ?? "");
    const vals = r.slice(ffyCol + 1).map((v) => cell(v ?? ""));
    if (/^Target/i.test(kind)) {
      pending = {
        part,
        comparator: comparatorOf(kind),
        targets: vals,
        baselineYear: baselineCol >= 0 ? count(r[baselineCol]) : null,
      };
    } else if (/^Data/i.test(kind)) {
      const t = pending?.part === part ? pending : null;
      if (baselineCol >= 0 && r[baselineCol]?.trim()) {
        indicator.baseline.push({ group: part || null, year: t?.baselineYear ?? null, data: cell(r[baselineCol]!) });
      }
      years.forEach((year, i) => {
        if (year == null) return;
        const target = t?.targets[i] ?? null;
        const actual = vals[i]!;
        indicator.history.push({
          group: part || null,
          ffy: year,
          target: target?.raw ? target : null,
          comparator: t?.comparator ?? null,
          actual: actual.raw ? actual : null,
        });
      });
      pending = null;
    }
  }
}

/** Baseline table: any table whose header names "Baseline Year"/"Baseline Data" (may have leading label columns). */
function parseBaselineTable(rows: string[][], indicator: SppIndicator) {
  const header = rows[0]!.map(norm);
  const yearCol = header.findIndex((h) => /Baseline Year/i.test(h));
  const dataCol = header.findIndex((h) => /Baseline Data/i.test(h));
  if (yearCol < 0 || dataCol < 0) return;
  const labelCols = header.map((_, i) => i).filter((i) => i !== yearCol && i !== dataCol);
  for (const r of rows.slice(1)) {
    const label = labelCols
      .map((i) => norm(r[i] ?? ""))
      .filter(Boolean)
      .join(" — ");
    indicator.baseline.push({ group: label || null, year: count(r[yearCol]), data: cell(r[dataCol] ?? "") });
  }
}

/** Targets table with label columns: ["Subject","Group","Group Name", ...years]. */
function parseLabeledTargets(rows: string[][], indicator: SppIndicator) {
  const header = rows[0]!.map(norm);
  const yearCols = header.map((h, i) => (isYear(h) ? i : -1)).filter((i) => i >= 0);
  const labelCols = header.map((_, i) => i).filter((i) => !yearCols.includes(i));
  for (const r of rows.slice(1)) {
    const rawLabel = labelCols.map((i) => norm(r[i] ?? "")).filter(Boolean).join(" — ");
    const comparator = comparatorOf(rawLabel);
    const group = norm(rawLabel.replace(/[<>]=/g, "")) || null;
    for (const i of yearCols) {
      const target = cell(r[i] ?? "");
      if (target.raw) indicator.targets.push({ group, ffy: Number(header[i]), comparator, target });
    }
  }
}

/** Current-year measure table: has Status + Slippage columns. */
function parseMeasureTable(caption: string, rows: string[][], indicator: SppIndicator, ffy: number) {
  const header = rows[0]!.map(norm);
  const col = (re: RegExp, exclude?: number[]) => header.findIndex((h, i) => re.test(h) && !(exclude ?? []).includes(i));
  const statusCol = col(/^Status$/i);
  const slippageCol = col(/^Slippage$/i);
  const actualCol = col(new RegExp(`FFY ${ffy}.*Data`, "i"));
  const targetCol = col(/Target/i);
  const priorCol = header.findIndex((h, i) => /FFY \d{4} Data/i.test(h) && i !== actualCol);
  const numberCols = header
    .map((h, i) => (/(^|\W)(number|#) of/i.test(h) ? i : -1))
    .filter((i) => i >= 0 && ![statusCol, slippageCol, actualCol, targetCol, priorCol].includes(i));
  const special = new Set([statusCol, slippageCol, actualCol, targetCol, priorCol, ...numberCols]);
  const firstSpecial = Math.min(...[...special].filter((i) => i >= 0));
  const labelCols = header.map((_, i) => i).filter((i) => i < firstSpecial);

  for (const r of rows.slice(1)) {
    if (r.length < 3) continue;
    const group = labelCols.map((i) => norm(r[i] ?? "")).filter(Boolean).join(" — ");
    const get = (i: number) => (i >= 0 && r[i]?.trim() ? cell(r[i]!) : null);
    indicator.measures.push({
      section: caption,
      group: group || null,
      numerator: numberCols[0] != null ? count(r[numberCols[0]]) : null,
      denominator: numberCols[1] != null ? count(r[numberCols[1]]) : null,
      prior: get(priorCol),
      target: get(targetCol),
      actual: get(actualCol),
      status: statusCol >= 0 ? norm(r[statusCol] ?? "") || null : null,
      slippage: slippageCol >= 0 ? norm(r[slippageCol] ?? "") || null : null,
    });
  }
}

function parseIndicator(section: Section, ffy: number): SppIndicator {
  const indicator: SppIndicator = {
    id: section.id!,
    title: section.title!,
    monitoringPriority: null,
    kind: null,
    baseline: [],
    history: [],
    targets: [],
    measures: [],
    tables: [],
  };

  for (const b of section.blocks) {
    if (b.type !== "p") continue;
    const t = norm(b.text);
    if (!indicator.monitoringPriority) {
      const m = /^Monitoring Priority:\s*(.+)$/.exec(t);
      if (m) indicator.monitoringPriority = norm(m[1]!);
    }
    if (!indicator.kind) {
      if (/^Results indicator:/i.test(t)) indicator.kind = "results";
      else if (/^Compliance indicator:/i.test(t)) indicator.kind = "compliance";
    }
  }

  for (const { caption, rows } of tablesWithCaptions(section.blocks)) {
    indicator.tables.push({ section: caption, rows });
    const header = (rows[0] ?? []).map(norm);
    if (rows.length < 2 || header.length < 2) continue;

    const hasStatus = header.some((h) => /^Status$/i.test(h)) && header.some((h) => /^Slippage$/i.test(h));
    const isTargetsCaption = /^Targets\b/i.test(caption);
    if (hasStatus) {
      parseMeasureTable(caption, rows, indicator, ffy);
    } else if (header.includes("FFY") && header[0] !== "FFY") {
      // ["Part","Baseline","FFY",...] — combined baseline + history per part.
      parsePartedHistory(rows, indicator);
    } else if (header[0] === "FFY") {
      parseFfyMatrix(rows, indicator, isTargetsCaption && !rows.some((r) => /^Data/i.test(r[0] ?? "")));
    } else if (header.some((h) => /Baseline Year/i.test(h))) {
      parseBaselineTable(rows, indicator);
    } else if (isTargetsCaption && header.some(isYear)) {
      parseLabeledTargets(rows, indicator);
    }
  }
  return indicator;
}

// ---------------------------------------------------------------------------
// Determination enclosures
// ---------------------------------------------------------------------------

function parseDetermination(section: Section): Determination {
  const det: Determination = {
    determination: null,
    rdaPercentage: null,
    scoring: [],
    resultsMatrix: [],
    complianceMatrix: [],
    timelyAccurateScore: null,
    tables: [],
  };

  for (const { caption, rows } of tablesWithCaptions(section.blocks)) {
    det.tables.push({ section: caption, rows });
    const header = (rows[0] ?? []).map(norm);

    if (header[header.length - 1] === "Determination" && rows[1]) {
      det.rdaPercentage = cell(rows[1][0] ?? "");
      det.determination = norm(rows[1][rows[1].length - 1] ?? "") || null;
    } else if (header[0] === "Section" && header.some((h) => /Points Earned/i.test(h))) {
      for (const r of rows.slice(1)) {
        det.scoring.push({
          section: norm(r[0] ?? ""),
          pointsAvailable: count(r[1]),
          pointsEarned: count(r[2]),
          score: r[3]?.trim() ? cell(r[3]!) : null,
        });
      }
    } else if (/Elements$/.test(header[0] ?? "") && header.some((h) => /^Score$/i.test(h))) {
      const gradeCol = header.findIndex((h) => /^Grade$/i.test(h));
      const perfCol = header.findIndex((h) => /Performance/i.test(h));
      const scoreCol = header.findIndex((h) => /^Score$/i.test(h));
      for (const r of rows.slice(1)) {
        det.resultsMatrix.push({
          element: norm(r[0] ?? ""),
          grade: gradeCol >= 0 ? norm(r[gradeCol] ?? "") || null : null,
          performance: perfCol >= 0 && r[perfCol]?.trim() ? cell(r[perfCol]!) : null,
          score: scoreCol >= 0 ? count(r[scoreCol]) : null,
        });
      }
    } else if (/Compliance Indicator/i.test(header[0] ?? "")) {
      for (const r of rows.slice(1)) {
        const label = norm(r[0] ?? "");
        const ind = /^Indicator (\d+[A-D]?)\s*:/.exec(label);
        // Short rows ("Longstanding Noncompliance", score only) keep their cells right-aligned to Score.
        const scoreRaw = r[r.length - 1];
        det.complianceMatrix.push({
          indicator: ind ? ind[1]! : null,
          label,
          performance: r.length >= 3 && r[1]?.trim() ? cell(r[1]!) : null,
          fullCorrection: r.length >= 4 ? norm(r[2] ?? "") || null : null,
          score: count(scoreRaw),
        });
      }
    } else if (header[0]?.startsWith("A. APR Grand Total") || rows.some((r) => /Indicator Score/i.test(r[0] ?? ""))) {
      const scoreRow = rows.find((r) => /Indicator Score/i.test(r[0] ?? ""));
      if (scoreRow) det.timelyAccurateScore = cell(scoreRow[scoreRow.length - 1] ?? "");
    }
  }
  return det;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Parse an EMAPS-generated Part B SPP/APR block stream.
 *
 * @param ffy Federal fiscal year the report covers, if known from the source
 *            catalog (e.g. 2023). When omitted it is detected from the title
 *            page ("For reporting on FFY 2023").
 */
export function parseSppApr(blocks: DocxBlock[], ffy?: number): SppAprReport {
  const sections = splitSections(blocks);

  // Title page: "...PART B / for ... / For reporting on / FFY 2023 / South Carolina".
  // Scanned from the raw stream (capped to the first ~40 blocks) because the
  // title's heading style varies by vintage.
  const front = blocks.slice(0, 40).filter((b): b is Extract<DocxBlock, { type: "p" }> => b.type === "p" && !!b.text.trim());
  let detectedFfy: number | null = null;
  let stateName: string | null = null;
  for (let i = 0; i < front.length; i++) {
    const m = /^For reporting on\s+FFY\s+(\d{4})$/.exec(norm(front[i]!.text)) ?? /^FFY\s+(\d{4})$/.exec(norm(front[i]!.text));
    if (m) {
      detectedFfy = Number(m[1]);
      stateName = front[i + 1] ? norm(front[i + 1]!.text) : null;
      if (stateName && /DUE|DEPARTMENT/i.test(stateName)) stateName = null;
      break;
    }
  }
  const year = ffy ?? detectedFfy;
  if (year == null) throw new Error("could not determine FFY: pass ffy explicitly");

  let submittedOn: string | null = null;
  const cert = sections.find((s) => s.kind === "certification");
  if (cert) {
    const paras = cert.blocks.filter((b): b is Extract<DocxBlock, { type: "p" }> => b.type === "p");
    const i = paras.findIndex((p) => /^Submitted on:?$/i.test(norm(p.text)));
    if (i >= 0 && paras[i + 1]) submittedOn = norm(paras[i + 1]!.text) || null;
  }

  const indicators = sections.filter((s) => s.kind === "indicator").map((s) => parseIndicator(s, year));
  const detSection = sections.find((s) => s.kind === "determination");

  return {
    ffy: year,
    part: "B",
    stateName,
    submittedOn,
    indicators,
    determination: detSection ? parseDetermination(detSection) : null,
  };
}
