import Link from "next/link";

/**
 * Site identity only. The jurisdiction picker used to live here, which was the
 * problem — sitting in the header it read as branding, while actually governing
 * every figure on the page. It now lives in the scope bar directly above the
 * content it controls.
 */
export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="container">
        <div>
          <h1>
            <Link href="/">Special Education Data Explorer</Link>
          </h1>
          <p className="tag">IDEA Section 618 · U.S. Department of Education</p>
        </div>
      </div>
    </header>
  );
}
