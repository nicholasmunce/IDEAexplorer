# Design

## Goal & audience

Make federal special-education data for a state legible to a **non-expert public
audience**. The hard part is not charts — it is turning inconsistent federal
releases into one trustworthy, well-captioned dataset, and being honest about
its limits (suppression, denominators, biennial gaps).

## Principles

1. **State-agnostic.** State is a parameter (FIPS), never a constant. The data
   model, paths, and CLI all key off it so "add a state" is config, not code.
2. **Build-time ETL, not live fetch.** Federal endpoints are slow and update at
   most annually. We ingest once into committed normalized files; the web app
   reads static data. No federal API calls at request time.
3. **One schema, many sources.** Every source normalizes to the same tidy
   `NormalizedRecord`. The UI never learns source-specific quirks.
4. **Suppression is first-class.** Privacy-suppressed values are modeled
   explicitly (`suppressed: true`, `value: null`) and surfaced to users, never
   silently dropped or treated as zero.
5. **Counts need context.** Raw counts are paired with enrollment denominators
   so the public sees rates, not just big numbers.

## The data landscape (what we learned probing the real sources)

| Source | Access | Special-ed detail | Geography | Cadence |
| --- | --- | --- | --- | --- |
| Urban Institute API (CRDC) | JSON REST, filter by `fips` | `disability` = served under IDEA / Section 504 only / neither — **binary**, not by category | school → district → state | biennial (CRDC) |
| Urban Institute API (CCD) | JSON REST | enrollment denominators | school → state | annual |
| IDEA Section 618 (OSEP) | annual CSV downloads | **federal disability categories** + **educational environment / LRE** + discipline, exiting, dispute resolution | state (and LEA files) | annual |

Key implication: **CRDC gives breadth with a coarse disability flag; IDEA 618
gives the fine-grained categories and LRE settings** that are the heart of
special-ed reporting. We need both. CRDC is wired up now (it has a real API);
IDEA 618 is the next ingest.

### Verified facts (from live calls, not assumptions)

- Urban response shape: `{ count, next, previous, results[] }`; `next` drives
  pagination. Filter with `?fips=<n>` (no leading zero).
- CRDC `disability` codes: `0` none, `1` IDEA, `2` Section 504 only, `99` total,
  and **`-3` = suppressed** (`-1` missing, `-2` n/a). Mapped in `schema.ts`.
- Real CA 2017 result: 6.23M total enrollment, 717,502 served under IDEA
  (~11.5%) — consistent with national special-ed rates, so the pipeline is
  producing trustworthy numbers.

## Data model

`ingest/schema.ts` defines `NormalizedRecord` — one observation in tidy form:

```
stateFips, state, year, source, dataset, metric,
geoLevel, geoId,
disability?, race?, sex?, environment?,   // dimensions, absent when N/A
value | null, suppressed
```

Source-specific codes map onto stable vocabularies (`DisabilityCategory`,
normalized `sex`) so the UI has one set of names. `DisabilityCategory` already
includes the fine-grained IDEA 618 categories so the 618 ingest drops in without
a schema change.

## Pipeline

```
sources/*.ts  ──normalize──▶  NormalizedRecord[]  ──aggregate──▶  data/<state>/<year>/state-summary.json
   (per source)                  (in run.ts)                          (web reads this)
```

`run.ts` rolls school-level records up to per-`(dataset, metric, disability,
sex)` state aggregates, summing real values while **counting** (not summing)
suppressed schools — so the UI can disclose how much is hidden.

## Expanded IDEA 618 pipeline (`ingest/run618.ts`)

The original pipeline ingested one slice (child count + LRE) for one state-year.
The expanded pipeline ingests **every modeled Part B collection, all states +
national, multiple years**, keyed off a catalog resolved at build time.

```
lib/catalog.ts ──CKAN──▶ year→CSV URL per collection (not hardcoded)
sources/idea618/index.ts ─▶ one parser per collection → NormalizedRecord[]
run618.ts ─▶ download once per (collection, year), parse all states,
             roll up national, build derived profiles, write a manifest.
```

Collections modeled (CKAN packages under data.ed.gov): **Child Count &
Educational Environments, Exiting, Discipline, Personnel, Dispute Resolution.**
Assessment is catalogued but not yet parsed (its wide, multi-line proficiency
layout needs its own parser).

### Storage layout — facts vs. derived

Two layers, so the model is reusable *and* the static web app does no joins:

```
data/618/
  manifest.json                       catalog, collections, years, provenance
  facts/<collection>/<year>.json      normalized NormalizedRecords (all states + US), minified
  derived/national.json               precomputed national profile
  derived/states/<FIPS>.json          precomputed per-state profile (the web reads this)
```

- **Facts** are the tidy source of truth (one observation per row). ~50 MB,
  partitioned by collection/year. Reusable by any consumer; enables recompute
  without re-fetching. (Future: short keys / columnar to shrink ~3-4×.)
- **Derived** profiles (~0.4 MB total) are the web-optimized view: headline
  figures, category/LRE breakdowns, exit/graduation rates, discipline and
  personnel summaries, and multi-year series — built by `ingest/derive/profile.ts`.
- **National** ("US") is summed from the 50 states + DC at ingest, not a file row.

### Data caveats learned (verified against live files)

- **Format drift**: legacy child-count files (≤2022-23) populate "Ages 6-21"
  only for *All Disabilities*; per-category/environment counts live in per-age
  columns. So the *total-served trend* is correct for every year, but
  category/LRE *breakdowns* are reliable from the modern layout (2023-24+).
  Derived breakdowns take the latest year, so they're correct; legacy-year
  breakdowns are a known gap.
- Sex columns are absent in some vintages (2019-20) — the parser emits the total
  regardless and skips the male/female split when missing.
- Suppression markers `x`/`*` → `suppressed: true`; `-`/blank → not available.

## SPP/APR ingest (`ingest/runsppapr.ts`)

Every state must submit a **State Performance Plan / Annual Performance Report**
to OSEP each February, covering 18 Part B indicators: graduation (1), dropout
(2), assessment participation/proficiency (3A-3D), suspension/expulsion (4A-4B),
LRE environments (5-6), preschool outcomes (7), parent involvement (8),
disproportionality (9-10), child find (11), early-childhood transition (12),
secondary transition (13), post-school outcomes (14), dispute resolution
(15-16), the SSIP (17), and general supervision (18). OSEP responds with an
annual **determination** (Meets Requirements / Needs Assistance / Needs
Intervention / Needs Substantial Intervention).

### What we learned digging into the documents

- States post these as **PDFs** (e.g. SC's FY2023 report is a 118-page PDF),
  but the PDFs are just exports of a report generated by OSEP's **EMAPS**
  reporting tool — and OSEP publishes the **same document as .docx for every
  entity** at https://sites.ed.gov/idea/spp-apr-letters with predictable file
  names (`SC-B-SPP-APR-FFY23.docx`; `-B-SPP-FFY20/21` and `-B-SPPAPR-FFY19`
  for older vintages). So the parser targets the .docx twin: deterministic
  XML tables instead of PDF layout heuristics, one parser for all 60 entities
  (50 states + DC + territories + freely associated states + BIE).
- Per indicator the report carries: baseline (year + value), **historical
  target-vs-actual series by FFY**, current targets through FFY 2025,
  prepopulated 618/EDFacts source data, and the current-year measure rows —
  numerator, denominator, value, target, **status** ("Met target" / "Did not
  meet target") and **slippage** — plus long narratives (not extracted in v1).
- The **Determination Enclosures** section embeds the RDA matrix (determination
  + RDA percentage), results & compliance matrices, the data rubric, the 618
  dispute-resolution tables, and the full determination letter.
- Format drift across vintages is minor and handled: section headings are
  Heading2 in FFY22+ exports but Heading1 earlier; footnote markers are
  superscript runs (dropped, else they glue onto values: "54.4%" + "2");
  suppressed counts appear as `*` (kept as raw, numeric value null).
- Determination enclosures are embedded only from FFY21 on (verified: the
  FFY19/20 .docx files contain no "Determination Enclosures" section).
  Indicator 18 (General Supervision) first appears in FFY23; FFY19 predates
  the 3A-3D assessment split. Ingested and verified: FFY 2019-2023 × all 60
  entities, 300/300 parsed with zero failures.

### Pipeline & storage

```
lib/zip.ts + lib/docx.ts   dependency-free .docx → block stream (styled paragraphs, tables)
sources/sppapr.ts          blocks → SppAprReport (indicators + determination)
runsppapr.ts               fetch per (entity, FFY) → data/raw/sppapr/ (gitignored cache)
                           → data/sppapr/<ffy>/<CODE>.json + manifest.json
```

Every table is also preserved raw (`indicator.tables[]`) with its caption, so
anything the typed extraction misses is still recoverable without re-fetching.
`--file report.docx --state SC` parses a state-posted file that is not on the
federal page yet (states post the newest year first; OSEP posts after
determinations in June).

## SPP/APR web layer (`ingest/derive/sppapr.ts` → `site/app/spp/`)

The parsed reports are faithful to the documents, which makes them a poor thing
to render: each report restates five prior years, sub-measures are labelled with
whole sentences, and the same fact appears in several tables. A derive step
turns the corpus into **two orthogonal slices of one cube**, so each of the four
questions the UI answers is a single file read with no joins:

```
data/sppapr/derived/
  index.json              entities, indicator catalog, every determination
  states/<CODE>.json      one entity   × every indicator × every FFY   (views 1-2)
  indicators/<ID>.json    one indicator × every entity   × every FFY   (views 3-4)
```

`node ingest/runsppaprderive.ts` rebuilds it from the committed corpus — no
network, so it is cheap to re-run after a parser change.

### Building the multi-year series

The reports carry the same fact in two shapes: a `history` table restating the
five prior years, and `measures` rows for the year the report covers. Merging
them across the five ingested reports yields **FFY 2014-2023** — twice the depth
of the reports themselves, because the FFY 2019 report's history reaches back to
FFY 2014. Rules, in order of precedence:

- Later reports win for `target`/`actual`: a restatement is the corrected value.
- **A verdict the state published always beats one we compute.** Later reports
  restate only target and actual, so without this rule a computed verdict would
  silently overwrite the state's own "Did not meet target" — they disagree on
  exact ties and where a target carries rules the tables don't show.
- `N/A` is a real answer, not a missing one. In FFY 2020 the target equals the
  new baseline and no verdict is owed, so we record "no verdict" rather than
  manufacturing a "met" by comparing a number to itself (2,597 points).
- Every value is a percentage, so anything outside ±100 is a misread cell (a
  numerator that landed in the value column — 11 points, all indicator 3D). The
  number is rejected and the source text kept.

Sub-measures join across the two tables by a normalized key: `history` labels
them "A"/"A1", `measures` with a full sentence ("A. Number of children with IEPs
aged 5 …"), and indicator 3 needs both axes, so its key is subject + grade
("Reading Grade 4").

### Editorial metadata, checked against the documents

Each indicator carries a hand-written `direction` (which way is good) and a
`comparability` rating. Direction is **verified at build time**: `checkDirections`
tallies the `>=`/`<=` comparators the states themselves printed, per sub-measure,
and warns on any disagreement — which is how we caught that indicator 5's parts
point opposite ways (5A up is good, 5B down is good) and that a few states split
them further into A1/A2/A3. Cross-checking the computed verdict against the
10,856 verdicts states printed agrees 99.7% of the time.

`comparability` is the most important caption on the site. SPP/APR data looks
like a national league table and mostly is not one:

- `federal` — one federal definition, one federal source (indicators 5, 6, 12,
  13, 15, 16, 18). States are directly comparable.
- `mixed` — federally framed, state supplies a detail (1, 2, 3A, 11).
- `state-defined` — the state picks the test, survey, or threshold (3B-3D, 4A,
  4B, 7, 8, 9, 10, 14, 17). **Levels are not comparable across states**; only
  each state against its own target is meaningful.

### The cycle break

FFY 2020 opened a new measurement cycle: every state set fresh baselines and
targets, and OSEP reassigned indicator 3's sub-parts (FFY 2019's 3B was
*participation*; from FFY 2020 3B is *proficiency*). Trend charts draw the break
instead of smoothing over it, and indicator 3's series simply start at FFY 2020,
because stitching them would compare participation to proficiency.

### The four views

| Question | Page | Form |
| --- | --- | --- |
| One state over time | `/spp/state/<CODE>` | reported value vs. the state's own target, per indicator, with met/missed marks |
| One state in one year | `/spp/state/<CODE>` | scorecard of all 18 indicators for a chosen FFY, with year-over-year movement |
| All states in one year | `/spp/indicator/<ID>` | ranked bars with the 51-jurisdiction median |
| All states across years | `/spp/indicator/<ID>` | jurisdiction × FFY heatmap, by value or by whether the target was met |

Pages are prerendered per jurisdiction and per indicator; the year, sub-measure,
scope, sort, and highlight controls are client-side over the data already
embedded in the page, so there is still no fetch at request time.

Charts follow one encoding discipline: met-vs-missed is a green/red pair that
red-green colourblind readers cannot separate, so it **always carries a shape or
a word as well as a colour** (filled circle / diamond / hollow ring in charts, a
labelled chip in tables). Value heatmaps use a single-hue sequential ramp where
dark simply means "larger", with the direction stated in the legend rather than
implied by colour.

## Roadmap — five chunks of work

1. **Hosting & deployment** — Next.js *static export* to **Netlify**
   (`netlify.toml`); see below.
2. **Section 618 data expansion & data model** — *foundation, in progress.*
   Built: catalog resolver, 5 collections, all states + national, 2019-2025,
   facts + derived + manifest. Remaining: Assessment parser, CCD-enrollment
   denominators wired into derived (identification rate), legacy-year breakdowns.
3. **UI for the richer model** — move to Next.js; navigate collection × year ×
   category off the manifest + derived profiles.
4. **Trends & benchmarking** — multi-year series + state-vs-national comparison
   (reads the fact layer).
5. **Accessibility, trust & shareability** — WCAG AA, methodology/provenance,
   per-chart CSV/JSON export, deep links, SEO.

Decisions locked with the user: Next.js, Netlify, all-states + national
coverage, data model first.

## Deployment

Hosted on **Netlify** as a static export (`netlify.toml` at the repo root).
GitHub Pages was the earlier choice; Netlify replaced it because serving from a
domain root removes the repository-subpath `basePath` the Pages plan needed.
The `basePath` machinery is still in `next.config.mjs` and `site/lib/href.ts`,
so moving back or adding a second target costs one environment variable.

| | |
| --- | --- |
| Base directory | `site` |
| Build command | `npm run export` |
| Publish directory | `out` (relative to the base) |
| Node | 22 |

Two things to know before changing any of it:

- **The build command cannot be `next build`.** `next.config.mjs` only sets
  `output: "export"` when `NEXT_EXPORT=true`, because the dev server mishandles
  dynamic routes under that setting. A plain `next build` writes no `out/` and
  the deploy fails. `npm run export` sets the variable.
- **`NEXT_PUBLIC_BASE_PATH` must stay unset on Netlify.** It exists for the
  subpath case; at a domain root the empty default is correct.

Nothing is fetched at build time — every page is prerendered from the committed
JSON in `data/` — so the build is hermetic, needs no secrets, and cannot be
broken by a federal endpoint going down. Measured on the FFY 2019-2023 corpus: a
clean build takes **27 seconds** for 138 pages, and the deploy is 291 files,
27 MB uncompressed and roughly 1.9 MB over the wire. The heaviest page
(`/spp/indicator/7`, which embeds the whole cross-state cube for six
sub-measures) is 577 KB of HTML that compresses to about 42 KB.

## Open questions

- **District/school drill-down** vs. state-only (LEA files exist in CKAN).
- **Charting library** (lightweight) and accessibility approach for chunk 3/5.
- **Fact-layer size**: keep verbose JSON, or compact (short keys / gzip)?
