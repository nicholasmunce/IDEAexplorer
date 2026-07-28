import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileView, ScopedProfileView } from "@/components/ProfileView";
import { getManifest, getStateProfile } from "@/lib/data";
import { defaultScope } from "@/lib/scope";

export const dynamicParams = false;

export function generateStaticParams() {
  const params = getManifest().states.map((s) => ({ fips: s.fips }));
  // Escape hatch for fast preview builds: EXPORT_ONLY_FIPS=06,48 builds a subset.
  const only = process.env.EXPORT_ONLY_FIPS?.split(",").map((s) => s.trim());
  return only?.length ? params.filter((p) => only.includes(p.fips)) : params;
}

export function generateMetadata({ params }: { params: { fips: string } }): Metadata {
  const state = getManifest().states.find((s) => s.fips === params.fips);
  const name = state?.name ?? "State";
  return {
    title: `${name} — Special Education Data Explorer`,
    description: `IDEA Section 618 special-education data for ${name}: students served, settings, graduation, discipline, staffing, and disputes.`,
  };
}

export default function StatePage({ params }: { params: { fips: string } }) {
  const profile = getStateProfile(params.fips);
  // The fallback is what gets prerendered into the static HTML: the default
  // view, latest year, no peers. The client swaps in the URL's scope on mount.
  return (
    <Suspense fallback={<ProfileView profile={profile} scope={defaultScope(params.fips)} />}>
      <ScopedProfileView profile={profile} />
    </Suspense>
  );
}
