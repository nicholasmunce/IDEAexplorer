/**
 * Caveats, stated where they apply rather than buried in a methodology page.
 *
 * Every note here is a real property of the federal data that would otherwise
 * make a chart lie: a year that looks like a collapse but is a pandemic
 * artifact, a breakdown that is missing rather than zero, a denominator that
 * isn't what a reader would assume.
 */

export type NoteTone = "info" | "warn";

export function DataNote({ tone = "info", children }: { tone?: NoteTone; children: React.ReactNode }) {
  return (
    <p className={"data-note " + tone}>
      <span aria-hidden="true">{tone === "warn" ? "▲" : "ⓘ"}</span> {children}
    </p>
  );
}

/**
 * Child count published per-category figures in 2019-20 and again from 2023-24,
 * but the intervening files put them in per-age columns this pipeline does not
 * read. The totals are correct throughout; only the category split is missing —
 * which is worth saying, because an empty chart otherwise reads as "zero
 * students".
 */
export function MissingBreakdownNote({ what }: { what: string }) {
  return (
    <DataNote>
      {what} isn’t available for this year. Federal files from 2020-21 through 2022-23 report only the all-disabilities
      total for school-age students; the totals above are unaffected.
    </DataNote>
  );
}

/** 2020-21 discipline counts collapsed because schools were largely closed. */
export function CovidDisciplineNote() {
  return (
    <DataNote tone="warn">
      Disciplinary removals fell sharply in 2020-21 because most schools were closed or remote for much of the year.
      The drop is real but reflects the pandemic, not a change in practice.
    </DataNote>
  );
}

/** The identification-rate denominator, when it comes from a different year. */
export function EnrollmentYearNote({ ideaYear, ccdYear }: { ideaYear: number; ccdYear: number }) {
  if (ccdYear === ideaYear - 1) return null;
  return (
    <DataNote>
      Enrollment for {ideaYear - 1}–{String(ideaYear).slice(2)} hasn’t been published yet, so this rate uses{" "}
      {ccdYear}–{String(ccdYear + 1).slice(2)} enrollment as the denominator.
    </DataNote>
  );
}
