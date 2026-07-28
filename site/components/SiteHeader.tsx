"use client";

import { usePathname, useRouter } from "next/navigation";
import { href } from "@/lib/href";
import type { StateRef } from "@/lib/types";

/**
 * Header with the section nav and, on the IDEA 618 pages, a jurisdiction
 * picker. The SPP/APR section carries its own jurisdiction and indicator
 * pickers inside each view, so the header picker would fight them there.
 */
export function SiteHeader({ states }: { states: StateRef[] }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const inSpp = pathname.includes("/spp");
  const match = pathname.match(/\/state\/([A-Za-z0-9]+)/);
  const current = !inSpp && match ? match[1] : "US";

  return (
    <header className="site-header">
      <div className="container">
        <div>
          <h1>Special Education Data Explorer</h1>
          <p className="tag">U.S. Department of Education · IDEA</p>
        </div>
        {!inSpp ? (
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
        ) : null}
      </div>
      <nav className="site-nav" aria-label="Sections">
        <div className="container">
          <a href={href("/")} aria-current={!inSpp ? "page" : undefined}>
            Section 618 data
          </a>
          <a href={href("/spp/")} aria-current={inSpp ? "page" : undefined}>
            State performance (SPP/APR)
          </a>
        </div>
      </nav>
    </header>
  );
}
