/**
 * Scope — which jurisdictions and which year the reader is looking at.
 *
 * The URL is the only source of truth. Scope silently governs every number on
 * the page, so it has to be inspectable, shareable, and survive a reload; a
 * React state atom would give none of that. Every rule for reading and writing
 * it lives here so no component invents its own.
 *
 *   /                     national profile
 *   /state/06/            California's profile
 *   ?y=2024               the year all cards report (absent = each card's latest)
 *   ?peers=48,US          jurisdictions overlaid on this profile for comparison
 *   /compare/?metric=…&j=06,48,US&y=2024&mode=rate
 */

export const NATIONAL_FIPS = "US";

/** How many jurisdictions can be held side by side before charts stop reading. */
export const MAX_JURISDICTIONS = 6;

export interface Scope {
  /** The jurisdiction whose profile this is. */
  fips: string;
  /** Additional jurisdictions overlaid for comparison, in the order chosen. */
  peers: string[];
  /** Selected year, or null to let each collection use its own latest. */
  year: number | null;
}

/** Every jurisdiction in play, primary first. */
export function allOf(scope: Scope): string[] {
  return [scope.fips, ...scope.peers];
}

/**
 * Scope with nothing chosen: this jurisdiction alone, each collection on its own
 * latest year. This is what gets prerendered into the static HTML — search
 * params aren't knowable at build time — so it must be a view that stands on its
 * own, which it is: it's exactly what the site showed before scope existed.
 */
export function defaultScope(fips: string): Scope {
  return { fips, peers: [], year: null };
}

type Params = Pick<URLSearchParams, "get">;

function parseList(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const id = part.trim().toUpperCase();
    if (id) seen.add(id);
  }
  return [...seen];
}

function parseYear(raw: string | null): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 1990 && n < 2100 ? n : null;
}

export function parseScope(pathname: string, params: Params): Scope {
  const match = /\/state\/([A-Za-z0-9]+)/.exec(pathname);
  const fips = match ? match[1]!.toUpperCase() : NATIONAL_FIPS;
  return {
    fips,
    peers: parseList(params.get("peers"))
      .filter((p) => p !== fips)
      .slice(0, MAX_JURISDICTIONS - 1),
    year: parseYear(params.get("y")),
  };
}

/** Scope for the /compare route, where no single jurisdiction is primary. */
export function parseCompareScope(params: Params): {
  jurisdictions: string[];
  year: number | null;
  metric: string | null;
  mode: "rate" | "count";
} {
  const jurisdictions = parseList(params.get("j")).slice(0, MAX_JURISDICTIONS);
  return {
    jurisdictions: jurisdictions.length ? jurisdictions : [NATIONAL_FIPS],
    year: parseYear(params.get("y")),
    metric: params.get("metric"),
    mode: params.get("mode") === "count" ? "count" : "rate",
  };
}

function query(entries: [string, string | null | undefined][]): string {
  const sp = new URLSearchParams();
  for (const [k, v] of entries) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** URL for a profile page. National lives at the root, states under /state/. */
export function profileHref(scope: Scope): string {
  const base = scope.fips === NATIONAL_FIPS ? "/" : `/state/${scope.fips}/`;
  return (
    base +
    query([
      ["y", scope.year ? String(scope.year) : null],
      ["peers", scope.peers.join(",") || null],
    ])
  );
}

export function compareHref(opts: {
  jurisdictions: string[];
  metric?: string | null;
  year?: number | null;
  mode?: "rate" | "count";
}): string {
  return (
    "/compare/" +
    query([
      ["metric", opts.metric],
      ["j", opts.jurisdictions.slice(0, MAX_JURISDICTIONS).join(",") || null],
      ["y", opts.year ? String(opts.year) : null],
      ["mode", opts.mode === "count" ? "count" : null],
    ])
  );
}

/**
 * Selecting a jurisdiction in the picker. The first one chosen is the profile
 * you are on; the rest ride along as overlays, so checking a second box turns
 * the page into a comparison without navigating away from the place you came to
 * read about.
 */
export function scopeWithJurisdictions(scope: Scope, selected: string[]): Scope {
  const [primary = NATIONAL_FIPS, ...peers] = selected;
  return { ...scope, fips: primary, peers: peers.slice(0, MAX_JURISDICTIONS - 1) };
}

/**
 * The year a card should report: the selected one when that collection
 * published it, otherwise the collection's most recent year. Returning both
 * lets the card say which it did rather than silently substituting.
 */
export function resolveYear(
  years: number[] | undefined,
  selected: number | null,
): { year: number | null; substituted: boolean } {
  if (!years?.length) return { year: null, substituted: false };
  const latest = years[years.length - 1]!;
  if (selected == null) return { year: latest, substituted: false };
  if (years.includes(selected)) return { year: selected, substituted: false };
  // Prefer the newest year at or before the selection, so stepping back through
  // time doesn't jump forward to a year the reader already moved past.
  const earlier = years.filter((y) => y < selected);
  const fallback = earlier.length ? earlier[earlier.length - 1]! : years[0]!;
  return { year: fallback, substituted: true };
}
