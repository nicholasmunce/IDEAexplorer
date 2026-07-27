import type { Metadata } from "next";

import { StateView } from "@/components/spp/StateView";
import { getSppIndex, getSppState } from "@/lib/data";
import { sppHomeHref } from "@/lib/href";
import { ffyLong } from "@/lib/spp-format";

export const dynamicParams = false;

export function generateStaticParams() {
  const params = getSppIndex().entities.map((e) => ({ code: e.code }));
  // Escape hatch for fast preview builds: EXPORT_ONLY_SPP=SC,CA builds a subset.
  const only = process.env.EXPORT_ONLY_SPP?.split(",").map((s) => s.trim());
  return only?.length ? params.filter((p) => only.includes(p.code)) : params;
}

export function generateMetadata({ params }: { params: { code: string } }): Metadata {
  const entity = getSppIndex().entities.find((e) => e.code === params.code);
  const name = entity?.name ?? params.code;
  return {
    title: `${name} — State performance (SPP/APR)`,
    description: `${name}'s IDEA Part B performance against its own targets on all 18 SPP/APR indicators, plus OSEP's annual determination.`,
  };
}

export default function SppStatePage({ params }: { params: { code: string } }) {
  const index = getSppIndex();
  const state = getSppState(params.code);
  const reported = state.reportFfys;

  return (
    <>
      <div className="intro">
        <p className="spp-crumb">
          <a href={sppHomeHref()}>State performance (SPP/APR)</a>
        </p>
        <h2>{state.entity.name}</h2>
        <p>
          What {state.entity.name} reported to the federal government on the 18 IDEA Part B indicators, against the
          targets it set for itself — {ffyLong(reported[0]!)} through {ffyLong(reported[reported.length - 1]!)}.
        </p>
      </div>

      <StateView state={state} indicators={index.indicators} />
    </>
  );
}
