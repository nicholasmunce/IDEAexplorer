"use client";

/**
 * The year control.
 *
 * There wasn't one before, which was the worse half of the scope problem: each
 * card silently reported a different year (child count 2024-25, dispute
 * 2022-23), disclosed only in a footnote. A segmented control makes the whole
 * range visible at once, so the reader can see both which year they are in and
 * that other years exist.
 */

import { schoolYear } from "@/lib/format";

export function YearPicker({
  years,
  selected,
  onChange,
}: {
  years: number[];
  /** null means "each collection's own latest" — rendered as the newest year. */
  selected: number | null;
  onChange: (year: number) => void;
}) {
  if (years.length < 2) return null;
  const current = selected ?? years[years.length - 1]!;

  return (
    <div className="yp" role="group" aria-label="School year">
      <div className="yp-segments">
        {years.map((year) => (
          <button
            key={year}
            type="button"
            className={"yp-seg" + (year === current ? " current" : "")}
            aria-current={year === current ? "true" : undefined}
            onClick={() => onChange(year)}
          >
            {schoolYear(year)}
          </button>
        ))}
      </div>
      {/* Below the segment control's breakpoint the same choice, as a select. */}
      <label className="yp-select">
        <span className="sr-only">School year</span>
        <select value={current} onChange={(e) => onChange(Number(e.target.value))}>
          {years.map((year) => (
            <option key={year} value={year}>
              {schoolYear(year)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
