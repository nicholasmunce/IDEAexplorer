import { Suspense } from "react";
import { ProfileView, ScopedProfileView } from "@/components/ProfileView";
import { getNationalProfile } from "@/lib/data";
import { defaultScope, NATIONAL_FIPS } from "@/lib/scope";

export default function HomePage() {
  const profile = getNationalProfile();
  // The fallback is what gets prerendered into the static HTML: the default
  // view, latest year, no peers. The client swaps in the URL's scope on mount.
  return (
    <Suspense fallback={<ProfileView profile={profile} scope={defaultScope(NATIONAL_FIPS)} />}>
      <ScopedProfileView profile={profile} />
    </Suspense>
  );
}
