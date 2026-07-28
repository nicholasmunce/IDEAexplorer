import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { ScopeBarLive, ScopeBarStatic } from "@/components/ScopeBar";
import { getManifest } from "@/lib/data";
import { NATIONAL_FIPS } from "@/lib/scope";

export const metadata: Metadata = {
  title: "Special Education Data Explorer",
  description:
    "Federal IDEA Section 618 special-education data — students served, educational settings, graduation, discipline, staffing, and disputes — compared across states and school years.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const manifest = getManifest();

  // National is one of the choices, not a separate "home" — listing it first in
  // the same picker is what makes that legible.
  const jurisdictions = [
    { fips: NATIONAL_FIPS, usps: "US", name: "United States (national)" },
    ...manifest.states,
  ];
  const years = [...new Set(manifest.collections.flatMap((c) => c.years))].sort((a, b) => a - b);

  return (
    <html lang="en">
      <body>
        <SiteHeader />
        {/* The fallback is prerendered, so the bar ships in the HTML rather
            than appearing only once JavaScript runs. */}
        <Suspense fallback={<ScopeBarStatic states={jurisdictions} years={years} />}>
          <ScopeBarLive states={jurisdictions} years={years} />
        </Suspense>
        <main className="container">{children}</main>
        <footer className="footer">
          <div className="container">
            Data: U.S. Department of Education, Office of Special Education Programs (OSEP) — IDEA Section 618, via
            data.ed.gov. Enrollment denominators: NCES Common Core of Data via the Urban Institute. Official published
            counts; some small values are withheld for student privacy and are shown as “withheld”, never as zero.
            National figures are the sum of the 50 states and the District of Columbia.
          </div>
        </footer>
      </body>
    </html>
  );
}
