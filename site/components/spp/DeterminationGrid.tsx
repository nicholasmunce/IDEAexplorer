import { DeterminationChip } from "./DeterminationChip";
import { sppStateHref } from "@/lib/href";
import { determinationSlug, ffyLabel } from "@/lib/spp-format";
import type { SppIndexFile } from "@/lib/spp-types";

/**
 * OSEP's verdict for every jurisdiction and every year it issued one — the one
 * SPP/APR figure that genuinely is comparable across states, because OSEP
 * applies the same scoring matrix to all of them.
 */
export function DeterminationGrid({ index }: { index: SppIndexFile }) {
  const ffys = [...new Set(index.determinations.map((d) => d.ffy))].sort((a, b) => a - b);
  if (!ffys.length) return null;

  const byCode = new Map<string, Map<number, string | null>>();
  for (const d of index.determinations) {
    let m = byCode.get(d.code);
    if (!m) byCode.set(d.code, (m = new Map()));
    m.set(d.ffy, d.determination);
  }

  const rows = index.entities.filter((e) => byCode.has(e.code));
  const latest = ffys[ffys.length - 1]!;

  // Headline counts for the most recent year, best category first.
  const tally = new Map<string, number>();
  for (const e of rows) {
    const d = byCode.get(e.code)?.get(latest) ?? null;
    if (d) tally.set(d, (tally.get(d) ?? 0) + 1);
  }
  const ORDER = ["meets", "assistance", "intervention", "substantial"];
  const tallied = [...tally.entries()].sort(
    (a, b) => ORDER.indexOf(determinationSlug(a[0])) - ORDER.indexOf(determinationSlug(b[0])),
  );

  return (
    <section className="card" id="determinations" aria-labelledby="det-grid-h">
      <h3 id="det-grid-h">OSEP determinations, every jurisdiction</h3>
      <p className="caption">
        Each year OSEP scores every state on results and compliance and issues one of four determinations. Unlike most
        indicator values, these <em>are</em> comparable: the same federal scoring matrix is applied to everyone.
      </p>

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        {tallied.map(([label, n]) => (
          <div className="stat" key={label}>
            <div className="num">{n}</div>
            <div className="lbl">
              <DeterminationChip value={label} /> in {ffyLabel(latest)}
            </div>
          </div>
        ))}
      </div>

      <div className="spp-table-wrap">
        <table className="spp-grid det">
          <caption className="sr-only">OSEP determination by jurisdiction and federal fiscal year</caption>
          <thead>
            <tr>
              <th scope="col" className="spp-grid-name">
                Jurisdiction
              </th>
              {ffys.map((y) => (
                <th scope="col" key={y}>
                  {ffyLabel(y)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.code}>
                <th scope="row" className="spp-grid-name">
                  <a href={sppStateHref(e.code)}>{e.name}</a>
                </th>
                {ffys.map((y) => (
                  <td key={y}>
                    <DeterminationChip value={byCode.get(e.code)?.get(y) ?? null} short />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="spp-legend static">
        <span className="key">MR — Meets Requirements</span>
        <span className="key">NA — Needs Assistance</span>
        <span className="key">NI — Needs Intervention</span>
        <span className="key">NSI — Needs Substantial Intervention</span>
      </p>
      <p className="source-note">
        Determinations are embedded in the reports from FFY 2021 onward; the FFY 2019 and 2020 documents do not carry
        them.
      </p>
    </section>
  );
}
