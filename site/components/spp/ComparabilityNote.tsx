import { COMPARABILITY_BLURB, COMPARABILITY_LABEL, directionPhrase } from "@/lib/spp-format";
import type { IndicatorMeta } from "@/lib/spp-types";

/**
 * The most important caption on the site. SPP/APR numbers look like a national
 * league table and mostly are not one: for over half the indicators each state
 * picks its own instrument or threshold. Say so wherever the numbers appear.
 */
export function ComparabilityNote({ meta }: { meta: IndicatorMeta }) {
  return (
    <div className={`spp-compare ${meta.comparability}`}>
      <p className="spp-compare-head">
        <span className="spp-compare-badge">{COMPARABILITY_LABEL[meta.comparability]}</span>
        <span className="spp-compare-dir">{directionPhrase(meta.direction)}</span>
      </p>
      <p className="spp-compare-body">
        {COMPARABILITY_BLURB[meta.comparability]} <span className="spp-compare-detail">{meta.note}</span>
      </p>
    </div>
  );
}
