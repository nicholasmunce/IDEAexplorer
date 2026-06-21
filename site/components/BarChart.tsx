export interface BarRow {
  label: string;
  value: number;
  display?: string;
}

/** Accessible horizontal bar chart. Each row is also a list item for SR users. */
export function BarChart({ rows, alt = false }: { rows: BarRow[]; alt?: boolean }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="bars" role="list">
      {rows.map((r, i) => (
        <li className="bar-row" key={i}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track" aria-hidden="true">
            <span
              className={"bar-fill" + (alt ? " alt" : "")}
              style={{ width: `${((r.value / max) * 100).toFixed(1)}%` }}
            />
          </span>
          <span className="bar-value">{r.display ?? r.value.toLocaleString("en-US")}</span>
        </li>
      ))}
    </ul>
  );
}
