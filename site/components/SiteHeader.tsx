"use client";

import { usePathname } from "next/navigation";
import { href } from "@/lib/href";

/**
 * Site identity and the section nav.
 *
 * The jurisdiction picker used to live here, which was the problem — sitting in
 * the header it read as branding, while actually governing every figure on the
 * page. It now lives in the scope bar directly above the content it controls.
 * The SPP/APR section keeps its own jurisdiction and indicator pickers inside
 * each view.
 */
export function SiteHeader() {
  const pathname = usePathname() || "/";
  const inSpp = pathname.includes("/spp");

  return (
    <header className="site-header">
      <div className="container">
        <div>
          <h1>
            <a href={href("/")}>Special Education Data Explorer</a>
          </h1>
          <p className="tag">U.S. Department of Education · IDEA</p>
        </div>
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
