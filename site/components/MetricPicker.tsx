"use client";

/**
 * Choose what to compare.
 *
 * The rate/count toggle is the important control here, not a convenience:
 * comparing California's 96,185 removals with Wyoming's 1,400 says almost
 * nothing, while comparing 128 and 96 removals per 1,000 students served says
 * something real. Rates are therefore the default, and counts are opt-in.
 */

import { schoolYear } from "@/lib/format";
import type { MetricDef } from "@/lib/types";

const COLLECTION_LABEL: Record<string, string> = {
  "child-count-environments": "Students served & settings",
  exiting: "Leaving school",
  discipline: "Discipline",
  personnel: "Workforce",
  "dispute-resolution": "Disputes",
};

export function MetricPicker({
  metrics,
  selected,
  mode,
  collectionYears,
  year,
  onSelect,
  onModeChange,
}: {
  metrics: MetricDef[];
  selected: MetricDef | null;
  mode: "rate" | "count";
  collectionYears: Record<string, number[]>;
  year: number | null;
  onSelect: (id: string) => void;
  onModeChange: (mode: "rate" | "count") => void;
}) {
  const visible = metrics.filter((m) => (mode === "count" ? m.unit === "count" : m.unit !== "count"));
  const groups = [...new Set(visible.map((m) => m.collection))];

  return (
    <div className="mp">
      <div className="mp-head">
        <h3 className="mp-title">Measure</h3>
        <div className="mp-mode" role="group" aria-label="Show as">
          <button
            type="button"
            className={"mp-mode-btn" + (mode === "rate" ? " current" : "")}
            aria-pressed={mode === "rate"}
            onClick={() => onModeChange("rate")}
          >
            Rates
          </button>
          <button
            type="button"
            className={"mp-mode-btn" + (mode === "count" ? " current" : "")}
            aria-pressed={mode === "count"}
            onClick={() => onModeChange("count")}
          >
            Counts
          </button>
        </div>
      </div>

      {mode === "count" ? (
        <p className="mp-warn">
          Counts scale with how many students a state has. Two states can look very different and be doing the same
          thing — use rates to compare places, counts to size them.
        </p>
      ) : null}

      {groups.map((collection) => {
        const years = collectionYears[collection] ?? [];
        const missing = year != null && years.length > 0 && !years.includes(year);
        return (
          <div className="mp-group" key={collection}>
            <h4 className="mp-group-title">
              {COLLECTION_LABEL[collection] ?? collection}
              {missing ? (
                <span className="mp-group-note"> · not collected for {schoolYear(year!)}</span>
              ) : null}
            </h4>
            <ul className="mp-list" role="list">
              {visible
                .filter((m) => m.collection === collection)
                .map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className={"mp-item" + (selected?.id === m.id ? " current" : "")}
                      aria-current={selected?.id === m.id ? "true" : undefined}
                      onClick={() => onSelect(m.id)}
                    >
                      {m.short}
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
