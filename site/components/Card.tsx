import type { ReactNode } from "react";
import Link from "next/link";
import { schoolYear } from "@/lib/format";

/**
 * A collection's section.
 *
 * The `scope` line is not decoration: scrolled past the page heading, a figure
 * like "96,185 removals" is unattributed unless the card itself says which place
 * and which year it describes. And because the 618 collections publish on
 * different schedules, a card often *cannot* honor the selected year — so it
 * says which year it fell back to instead of quietly showing another one.
 */
export function Card({
  title,
  caption,
  source,
  id,
  scope,
  dataYear,
  selectedYear,
  collectionLabel,
  compareHref,
  children,
}: {
  title: string;
  caption?: string;
  source?: string;
  id?: string;
  /** Jurisdiction name this card describes. */
  scope?: string;
  /** Year the figures below are actually from. */
  dataYear?: number | null;
  /** Year the reader asked for, when it differs from `dataYear`. */
  selectedYear?: number | null;
  collectionLabel?: string;
  /** Deep link into /compare for this card's headline metric. */
  compareHref?: string;
  children: ReactNode;
}) {
  const substituted =
    dataYear != null && selectedYear != null && dataYear !== selectedYear;

  return (
    <section className="card" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="card-head">
        <div>
          <h3 id={id ? `${id}-h` : undefined}>{title}</h3>
          {scope ? (
            <p className="card-scope">
              {scope}
              {dataYear != null ? <> · {schoolYear(dataYear)}</> : null}
            </p>
          ) : null}
        </div>
        {compareHref ? (
          <Link className="card-compare" href={compareHref}>
            Compare →
          </Link>
        ) : null}
      </div>

      {caption ? <p className="caption">{caption}</p> : null}

      {substituted ? (
        <p className="year-note">
          {collectionLabel ?? "This collection"} isn’t published for {schoolYear(selectedYear!)} — showing{" "}
          {schoolYear(dataYear!)}, the most recent year available.
        </p>
      ) : null}

      {children}
      {source ? <p className="source-note">{source}</p> : null}
    </section>
  );
}
