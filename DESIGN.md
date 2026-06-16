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

## Roadmap

1. **IDEA 618 ingest** *(next)* — resolve the current child-count &
   educational-environments CSV URLs from ed.gov, map disability-category and
   environment columns onto `NormalizedRecord`. Add `sources/idea618.ts` (stub
   exists) to `run.ts`. The hosts 403 the markdown fetcher, so fetch via the
   data.gov package API / direct CSV with `curl`-style requests.
2. **Rates** — join counts to CCD enrollment denominators in the aggregate step.
3. **Multi-year** — ingest several years per state for trend lines.
4. **Web app** — read `data/` and render: special-ed share of enrollment,
   disability-category breakdown, LRE/educational-environment distribution, and
   equity gaps (e.g. chronic absenteeism / discipline for IDEA vs. all students).
   Every chart annotated with source, year, and suppression caveats.
5. **More states** — already supported by the ingest; just run it.

## Open questions

- **Web stack**: Next.js (static export of `data/`) is the leading option for a
  public, mostly-static site. Decide when the data shape stabilizes.
- **District/school drill-down** vs. state-only for v1 (data exists for both).
- **Charting library** (e.g. a lightweight option) and accessibility for a
  public audience.
