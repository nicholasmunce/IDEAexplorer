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

## Roadmap — five chunks of work

1. **Hosting & deployment** — Next.js *static export* to **GitHub Pages** via a
   GitHub Actions build (repo `basePath`, no SSR).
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

Decisions locked with the user: Next.js, GitHub Pages, all-states + national
coverage, data model first.

## Open questions

- **District/school drill-down** vs. state-only (LEA files exist in CKAN).
- **Charting library** (lightweight) and accessibility approach for chunk 3/5.
- **Fact-layer size**: keep verbose JSON, or compact (short keys / gzip)?
