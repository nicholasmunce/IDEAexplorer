# Special Education Data Explorer

Clear public access to federal **special education** data for a U.S. state.

Federal agencies publish a great deal about students with disabilities — child
counts, educational settings, discipline, attendance — but it lives in slow
portals, biennial CSVs, and dense PDFs that almost nobody outside an agency can
navigate. This project fetches that data, normalizes it into one consistent
model, and (soon) visualizes it for a **general public audience**: parents,
advocates, journalists, and school-board members.

The initial focus is **one state at a time**, but nothing is hardcoded to a
single state — adding one is just another `--state` value.

## Status

Early, but end to end. The ingest pipeline runs against live federal data, and
the Next.js site renders both sections from the committed JSON.

| Piece | State |
| --- | --- |
| Ingest from Urban Institute API (CRDC, by disability) | ✅ working |
| Normalized data model | ✅ working |
| State-level aggregates written to `data/` | ✅ working |
| IDEA Section 618 ingest (disability *categories*, LRE settings) | ✅ working |
| Enrollment denominators + special-ed identification rate | ✅ working |
| Web app (visualizations) | ✅ first cut |
| SPP/APR ingest (18 indicators + determinations, every state) | ✅ working |
| SPP/APR web layer (state trends, one-year scorecards, cross-state views) | ✅ working |

## Data sources

- **[Urban Institute Education Data Portal](https://educationdata.urban.org/documentation/)**
  — clean JSON API wrapping NCES and the **Civil Rights Data Collection (CRDC)**.
  Our programmatic source; CRDC is disaggregated by `disability` (served under
  IDEA vs. Section 504), giving a school-level special-ed view filterable by
  state FIPS.
- **[IDEA Section 618 Data (USED / OSEP)](https://www.ed.gov/data/idea-section-618-data)**
  — the special-ed core: child counts by **federal disability category**
  (autism, specific learning disability, …) and by **educational environment**
  (Least Restrictive Environment). Published as annual CSVs; ingest is the next
  task.
- **NCES Common Core of Data (CCD)** — enrollment denominators (via the same
  Urban API), so counts can be shown as rates.
- **[SPP/APR reports (OSEP)](https://sites.ed.gov/idea/spp-apr-letters)** —
  every state's State Performance Plan / Annual Performance Report: targets
  and actuals for the 18 Part B indicators, plus OSEP's annual determination
  (Meets Requirements / Needs Assistance / Needs Intervention). States post
  these as PDFs, but OSEP publishes the identical EMAPS-generated document as
  .docx for all 60 entities — which is what we parse.

## Quick start

Requires **Node ≥ 23** (runs TypeScript directly — no build step, no
dependencies).

```bash
# Ingest a state-year (writes data/<state>/<year>/state-summary.json)
node ingest/run.ts --state CA --year 2017

# Any state by USPS abbreviation, FIPS code, or full name:
node ingest/run.ts --state "New York" --year 2017
node ingest/run.ts --state 48 --year 2017      # Texas

# Add --raw to also dump full school-level records under data/raw/
node ingest/run.ts --state CA --year 2017 --raw

# SPP/APR reports (18 indicators + OSEP determinations), every state:
node ingest/runsppapr.ts --ffy 2023            # all 60 entities, one FFY
node ingest/runsppapr.ts --from 2019 --to 2023 # full history
node ingest/runsppapr.ts --ffy 2023 --states SC,CA

# Rebuild the web-ready SPP/APR view from the committed corpus (no network):
node ingest/runsppaprderive.ts
```

Output is committed normalized JSON the web layer reads directly — no live API
calls at request time.

### View the web app

The site is a Next.js static export that reads the committed JSON at build time.

```bash
cd site
npm install
npm run dev                   # http://localhost:3000
npm run export                # static site in site/out/
```

Two sections:

- **Section 618 data** (`/`, `/state/<FIPS>`) — identification rate, disability
  categories, Least Restrictive Environment, graduation and dropout, discipline,
  staffing, and disputes, per state and nationally.
- **State performance / SPP/APR** (`/spp`) — every state's own targets and
  results on the 18 IDEA Part B indicators, plus OSEP's annual determination,
  in four views:

  | Question | Where | Form |
  | --- | --- | --- |
  | One state over time | `/spp/state/<CODE>` | reported value vs. that state's target, FFY 2014–2023 |
  | One state in one year | `/spp/state/<CODE>` | scorecard of all 18 indicators for a chosen year |
  | All states in one year | `/spp/indicator/<ID>` | ranked bars with the 51-jurisdiction median |
  | All states across years | `/spp/indicator/<ID>` | jurisdiction × year heatmap, by value or target met |

Every indicator is labelled with whether cross-state comparison is meaningful —
for over half of them each state picks its own test, survey, or threshold, so
the levels are **not** comparable and only each state's trend against its own
target is. See DESIGN.md for how that call was made and checked.

The older dependency-free prototype still lives in `web/` (`node web/build.ts
--state CA --year 2017 && node web/serve.mjs`).

## Layout

```
ingest/            Source fetchers + normalization (TypeScript, no deps)
  schema.ts        Shared NormalizedRecord model, code mappings, state lookup
  lib/csv.ts       Dependency-free CSV parser (for IDEA 618 files)
  lib/zip.ts       Dependency-free ZIP reader (for .docx containers)
  lib/docx.ts      .docx -> block stream (styled paragraphs + tables)
  sources/         One module per data source (urban.ts, idea618.ts, sppapr.ts, ccd.ts)
  derive/          Facts -> web-ready views (profile.ts for 618, sppapr.ts for SPP/APR)
  run.ts           CLI: ingest a state-year for all sources
  runsppapr.ts     CLI: ingest SPP/APR reports for all states
  runsppaprderive.ts  CLI: rebuild the SPP/APR web view from the committed corpus
data/              Committed normalized output, partitioned by state/year
site/              Next.js static-export site (reads data/ at build time)
web/               Earlier dependency-free prototype (build.ts inlines data, serve.mjs serves it)
DESIGN.md          Data landscape, schema rationale, architecture, roadmap
```

See [DESIGN.md](DESIGN.md) for the data model and architecture.
