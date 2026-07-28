export interface BarRow {
  label: string;
  value: number;
  display?: string;
  /**
   * Peer values for the same row, drawn as tick markers on the track. Lets a
   * breakdown be read against other jurisdictions without a second chart.
   */
  compare?: { label: string; value: number | null }[];
}

/** Accessible horizontal bar chart. Each row is also a list item for SR users. */
export function BarChart({ rows, alt = false }: { rows: BarRow[]; alt?: boolean }) {
  const max = Math.max(...rows.flatMap((r) => [r.value, ...(r.compare ?? []).map((c) => c.value ?? 0)]), 1);

  return (
    <ul className="bars" role="list">
      {rows.map((r, i) => {
        const peers = (r.compare ?? []).filter((c): c is { label: string; value: number } => c.value != null);
        return (
          <li className="bar-row" key={i}>
            <span className="bar-label">{r.label}</span>
            <span className="bar-track" aria-hidden="true">
              <span
                className={"bar-fill" + (alt ? " alt" : "")}
                style={{ width: `${((r.value / max) * 100).toFixed(1)}%` }}
              />
              {peers.map((c, j) => (
                <span
                  key={j}
                  className="bar-tick"
                  style={{ left: `${((c.value / max) * 100).toFixed(1)}%`, ["--tick" as string]: `var(--series-${j + 2})` }}
                />
              ))}
            </span>
            <span className="bar-value">
              {r.display ?? r.value.toLocaleString("en-US")}
              {peers.length ? (
                <span className="sr-only">
                  {peers.map((c) => `; ${c.label} ${c.value.toLocaleString("en-US")}`).join("")}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
