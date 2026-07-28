import type { Metadata } from "next";

import { IndicatorView } from "@/components/spp/IndicatorView";
import { getSppIndex, getSppIndicator } from "@/lib/data";
import { sppHomeHref } from "@/lib/href";

export const dynamicParams = false;

export function generateStaticParams() {
  return getSppIndex().indicators.map((i) => ({ id: i.id }));
}

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  const meta = getSppIndex().indicators.find((i) => i.id === params.id);
  const name = meta ? `Indicator ${meta.id}: ${meta.title}` : `Indicator ${params.id}`;
  return {
    title: `${name} — State performance (SPP/APR)`,
    description: meta
      ? `${name} across every U.S. state and territory, year by year, with each jurisdiction's own target. ${meta.note}`
      : undefined,
  };
}

export default function SppIndicatorPage({ params }: { params: { id: string } }) {
  const index = getSppIndex();
  const file = getSppIndicator(params.id);
  const meta = file.indicator;

  return (
    <>
      <div className="intro">
        <p className="spp-crumb">
          <a href={sppHomeHref()}>State performance (SPP/APR)</a>
        </p>
        <h2>
          <span className="spp-ind-id big">{meta.id}</span> {meta.title}
        </h2>
        <p>
          Every jurisdiction&apos;s reported value for this indicator, against the target each one set for itself.
          {meta.seriesStartsAt
            ? ` Shown from FFY ${meta.seriesStartsAt} onward — OSEP reassigned indicator 3's sub-parts that year, so earlier values under this label measured something else.`
            : ""}
        </p>
      </div>

      <IndicatorView file={file} entities={index.entities} />
    </>
  );
}
