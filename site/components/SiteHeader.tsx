"use client";

import { usePathname, useRouter } from "next/navigation";
import type { StateRef } from "@/lib/types";

/** Header with a jurisdiction picker. Navigates between prerendered pages. */
export function SiteHeader({ states }: { states: StateRef[] }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const match = pathname.match(/\/state\/([A-Za-z0-9]+)/);
  const current = match ? match[1] : "US";

  return (
    <header className="site-header">
      <div className="container">
        <div>
          <h1>Special Education Data Explorer</h1>
          <p className="tag">IDEA Section 618 · U.S. Department of Education</p>
        </div>
        <div className="header-select">
          <label htmlFor="jurisdiction">Jurisdiction</label>
          <select
            id="jurisdiction"
            value={current}
            onChange={(e) => {
              const v = e.target.value;
              router.push(v === "US" ? "/" : `/state/${v}/`);
            }}
          >
            <option value="US">United States (national)</option>
            {states.map((s) => (
              <option key={s.fips} value={s.fips}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
}
