import type { Metadata } from "next";

import { DeterminationGrid } from "@/components/spp/DeterminationGrid";
import { getSppIndex } from "@/lib/data";
import { SPP_SOURCE_URL } from "@/lib/spp-constants";
import { COMPARABILITY_LABEL, ffyLong } from "@/lib/spp-format";
import { sppIndicatorHref, sppStateHref } from "@/lib/href";

export const metadata: Metadata = {
  title: "State performance (SPP/APR) — Special Education Data Explorer",
  description:
    "Every state's IDEA Part B State Performance Plan / Annual Performance Report: 18 indicators, the targets each state set, and OSEP's annual determination.",
};

export default function SppHomePage() {
  const index = getSppIndex();
  const first = index.seriesFfys[0]!;
  const last = index.seriesFfys[index.seriesFfys.length - 1]!;

  return (
    <>
      <div className="intro">
        <h2>State performance on IDEA</h2>
        <p>
          Every state must tell the federal government each year how it is doing on 18 measures of special education —
          graduation, discipline, where children are taught, timely evaluations, transition planning, disputes — and set
          its own targets for improvement. This is that data for all {index.entities.length} reporting jurisdictions,
          {" "}
          {ffyLong(first)} through {ffyLong(last)}.
        </p>
      </div>

      <section className="card">
        <h3>How to read this</h3>
        <p className="caption">Two things make the SPP/APR easy to misread, so they are worth stating plainly.</p>
        <div className="split cols-2">
          <div>
            <h4 className="spp-subhead">Each state sets its own targets</h4>
            <p className="spp-body">
              A state that met every target may still be behind a state that missed all of its own. &ldquo;Met
              target&rdquo; means a state kept the promise it made, not that children are doing well. Both the value and
              the target are shown everywhere so you can judge each separately.
            </p>
          </div>
          <div>
            <h4 className="spp-subhead">Most indicators are not comparable across states</h4>
            <p className="spp-body">
              For over half the indicators the state chooses the test, the survey, or the threshold. Every indicator here
              carries a label saying whether cross-state comparison is meaningful — {" "}
              <em>{COMPARABILITY_LABEL.federal}</em>, <em>{COMPARABILITY_LABEL.mixed}</em>, or{" "}
              <em>{COMPARABILITY_LABEL["state-defined"]}</em>.
            </p>
          </div>
        </div>
      </section>

      <DeterminationGrid index={index} />

      <section className="card" id="indicators" aria-labelledby="indicators-h">
        <h3 id="indicators-h">The 18 indicators</h3>
        <p className="caption">
          Open an indicator to compare every jurisdiction in one year, or watch the whole country move across years.
        </p>
        <ul className="spp-ind-list" role="list">
          {index.indicators.map((i) => (
            <li key={i.id}>
              <a href={sppIndicatorHref(i.id)}>
                <span className="spp-ind-id">{i.id}</span>
                <span className="spp-ind-name">{i.short}</span>
              </a>
              <span className={`spp-tag ${i.comparability}`}>{COMPARABILITY_LABEL[i.comparability]}</span>
              {i.kind ? <span className={`spp-kind ${i.kind}`}>{i.kind}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="card" id="jurisdictions" aria-labelledby="jur-h">
        <h3 id="jur-h">Jurisdictions</h3>
        <p className="caption">
          All 50 states, the District of Columbia, the territories, the freely associated states, and the Bureau of
          Indian Education — each files the same report.
        </p>
        <ul className="spp-entity-list" role="list">
          {index.entities.map((e) => (
            <li key={e.code}>
              <a href={sppStateHref(e.code)}>{e.name}</a>
            </li>
          ))}
        </ul>
      </section>

      <p className="source-note">
        Source: <a href={SPP_SOURCE_URL}>OSEP SPP/APR and State Determination Letters</a>. Parsed from the .docx reports
        OSEP publishes for every jurisdiction. Data generated {new Date(index.generatedAt).toISOString().slice(0, 10)}.
      </p>
    </>
  );
}
