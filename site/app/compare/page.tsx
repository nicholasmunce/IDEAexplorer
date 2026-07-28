import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareView } from "@/components/CompareView";

export const metadata: Metadata = {
  title: "Compare jurisdictions — Special Education Data Explorer",
  description:
    "Compare IDEA Section 618 special-education measures across states and school years: identification, settings, graduation, discipline, staffing, and disputes.",
};

export default function ComparePage() {
  // One static page; the whole view is driven by URL search params.
  return (
    <Suspense fallback={null}>
      <CompareView />
    </Suspense>
  );
}
