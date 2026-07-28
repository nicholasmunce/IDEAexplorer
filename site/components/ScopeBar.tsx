"use client";

/**
 * The scope bar — what the page is showing, and the controls that change it.
 *
 * Jurisdiction and year govern every figure below, so they live here rather than
 * in the site header: pinned directly above the content, styled as controls, and
 * phrased as a sentence ("Showing California for 2024–25") so the relationship
 * between the control and the numbers is stated rather than implied. Being
 * sticky, it stays true no matter how far the reader scrolls.
 *
 * All state is held in the URL (see lib/scope.ts) — this component only reads it
 * and pushes new URLs.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { JurisdictionPicker } from "./JurisdictionPicker";
import { YearPicker } from "./YearPicker";
import {
  allOf,
  compareHref,
  NATIONAL_FIPS,
  parseCompareScope,
  parseScope,
  profileHref,
  scopeWithJurisdictions,
} from "@/lib/scope";
import type { StateRef } from "@/lib/types";

/** Search params as seen at build time: none of them. */
const NO_PARAMS = { get: () => null };

/**
 * Reads the live URL. Client-only — `useSearchParams()` opts the subtree out of
 * prerendering, which is why the static variant below exists.
 */
export function ScopeBarLive(props: { states: StateRef[]; years: number[] }) {
  return <ScopeBar {...props} params={useSearchParams()} />;
}

/**
 * The prerendered variant: `usePathname()` is safe under static export, so the
 * right jurisdiction still renders into the HTML — only the search-param parts
 * (year, peers) fall back to their defaults until the client takes over.
 */
export function ScopeBarStatic(props: { states: StateRef[]; years: number[] }) {
  return <ScopeBar {...props} params={NO_PARAMS} />;
}

function ScopeBar({
  states,
  years,
  params,
}: {
  states: StateRef[];
  years: number[];
  params: { get: (key: string) => string | null };
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = params;
  const onCompare = pathname.startsWith("/compare");

  // The SPP/APR section is a different dataset with its own jurisdiction and
  // indicator pickers inside each view. A 618 scope bar there would offer years
  // and peers that don't apply and would compete with the controls that do.
  if (pathname.includes("/spp")) return null;

  const compare = parseCompareScope(searchParams);
  const scope = parseScope(pathname, searchParams);
  const selected = onCompare ? compare.jurisdictions : allOf(scope);
  const year = onCompare ? compare.year : scope.year;

  const go = (href: string) => router.push(href);

  const setJurisdictions = (next: string[]) => {
    go(
      onCompare
        ? compareHref({ jurisdictions: next, metric: compare.metric, year: compare.year, mode: compare.mode })
        : profileHref(scopeWithJurisdictions(scope, next)),
    );
  };

  const setYear = (y: number) => {
    go(
      onCompare
        ? compareHref({ jurisdictions: compare.jurisdictions, metric: compare.metric, year: y, mode: compare.mode })
        : profileHref({ ...scope, year: y }),
    );
  };

  return (
    <div className="scopebar">
      <div className="container scopebar-inner">
        <div className="scope-field">
          <span className="scope-lead">Showing</span>
          <JurisdictionPicker states={states} selected={selected} onChange={setJurisdictions} />
        </div>

        <div className="scope-field">
          <span className="scope-lead">for</span>
          <YearPicker years={years} selected={year} onChange={setYear} />
        </div>

        <div className="scope-actions">
          {onCompare ? (
            <Link className="scope-link" href={profileHref({ fips: selected[0]!, peers: selected.slice(1), year })}>
              ← Back to profile
            </Link>
          ) : (
            <Link
              className="scope-link"
              href={compareHref({ jurisdictions: selected, year, metric: null })}
            >
              Compare in depth →
            </Link>
          )}
        </div>
      </div>
      {selected.length === 1 && !onCompare && scope.fips !== NATIONAL_FIPS ? (
        <div className="container scopebar-note">
          Figures are compared with the national total by default. Add a state above to compare with it too.
        </div>
      ) : null}
    </div>
  );
}
