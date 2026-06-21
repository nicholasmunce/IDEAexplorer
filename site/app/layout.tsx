import type { Metadata } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { getManifest } from "@/lib/data";

export const metadata: Metadata = {
  title: "Special Education Data Explorer",
  description:
    "Federal IDEA Section 618 special-education data — students served, educational settings, graduation, discipline, staffing, and disputes — for every U.S. state.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const manifest = getManifest();
  return (
    <html lang="en">
      <body>
        <SiteHeader states={manifest.states} />
        <main className="container">{children}</main>
        <footer className="footer">
          <div className="container">
            Data: U.S. Department of Education, Office of Special Education Programs (OSEP) — IDEA Section 618, via
            data.ed.gov. Official published counts; some small values are suppressed for student privacy. National
            figures are the sum of the 50 states and the District of Columbia.
          </div>
        </footer>
      </body>
    </html>
  );
}
