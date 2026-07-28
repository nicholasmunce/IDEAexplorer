"use client";

/**
 * One jurisdiction's profile, for the selected year, against its peers.
 *
 * Three things drive what renders: which jurisdiction (the route), which year
 * (`?y=`), and which peers are overlaid (`?peers=`). Breakdowns come from this
 * jurisdiction's prerendered profile; every peer figure and every trend line
 * comes from the comparison cube, so adding a peer costs one shared fetch rather
 * than another profile per state.
 *
 * Scope arrives as a **prop**, not from a hook, and that split matters: reading
 * `useSearchParams()` makes Next skip prerendering everything inside the nearest
 * Suspense boundary, which turned all 52 exported profile pages into empty
 * shells. So `ProfileView` stays free of URL hooks and can render on the server,
 * while {@link ScopedProfileView} reads the URL on the client. Pages render the
 * scoped one inside a Suspense boundary whose *fallback* is the default-scope
 * view — Next prerenders fallbacks, so the HTML ships with real content.
 */

import { usePathname, useSearchParams } from "next/navigation";
import { Card } from "./Card";
import { BarChart } from "./BarChart";
import { TrendChart } from "./TrendChart";
import { ComparisonRow } from "./ComparisonRow";
import { CovidDisciplineNote, DataNote, EnrollmentYearNote, MissingBreakdownNote } from "./DataNote";
import {
  disabilityName,
  environmentLabel,
  exitReasonName,
  fmt,
  fmt1,
  formatMetric,
  pct,
  personnelTypeName,
  schoolYear,
} from "@/lib/format";
import { HEADLINE_METRIC, metricById, trendOf, useSeries } from "@/lib/series";
import { allOf, compareHref, defaultScope, NATIONAL_FIPS, parseScope, resolveYear, type Scope } from "@/lib/scope";
import type { Profile, Section, Series } from "@/lib/types";

const SOURCE = "U.S. Dept. of Education, IDEA Section 618 (OSEP)";
const src = (collection: string, year: number) => `${SOURCE} — ${collection}, ${schoolYear(year)}.`;

const COLLECTION_LABEL: Record<string, string> = {
  "child-count-environments": "Child Count & Educational Environments",
  exiting: "Exiting",
  discipline: "Discipline",
  personnel: "Personnel",
  "dispute-resolution": "Dispute Resolution",
};

/** Reads scope from the URL. Client-only — see the note on prerendering above. */
export function ScopedProfileView({ profile }: { profile: Profile }) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  return <ProfileView profile={profile} scope={parseScope(pathname, searchParams)} />;
}

export function ProfileView({ profile, scope }: { profile: Profile; scope?: Scope }) {
  const resolvedScope = scope ?? defaultScope(profile.state.fips);
  const { series } = useSeries();

  const { state } = profile;
  const isNational = state.fips === NATIONAL_FIPS;

  // The national total is the one comparison that is always meaningful, so a
  // state profile carries it even when the reader has chosen no peers.
  const jurisdictions = isNational
    ? allOf(resolvedScope)
    : [...new Set([...allOf(resolvedScope), NATIONAL_FIPS])];

  /** Everything a card needs to state its own scope honestly. */
  function cardProps(collection: string, section: Section<unknown> | null) {
    const { year, substituted } = resolveYear(section?.years, resolvedScope.year);
    return {
      year,
      cardProps: {
        scope: state.name,
        dataYear: year,
        selectedYear: substituted ? resolvedScope.year : null,
        collectionLabel: COLLECTION_LABEL[collection],
        compareHref: compareHref({
          jurisdictions,
          metric: HEADLINE_METRIC[collection],
          year,
        }),
      },
    };
  }

  const cc = cardProps("child-count-environments", profile.childCount);
  const ex = cardProps("exiting", profile.exiting);
  const di = cardProps("discipline", profile.discipline);
  const pe = cardProps("personnel", profile.personnel);
  const dr = cardProps("dispute-resolution", profile.dispute);

  const childCount = cc.year != null ? profile.childCount?.byYear[cc.year] : undefined;
  const exiting = ex.year != null ? profile.exiting?.byYear[ex.year] : undefined;
  const discipline = di.year != null ? profile.discipline?.byYear[di.year] : undefined;
  const personnel = pe.year != null ? profile.personnel?.byYear[pe.year] : undefined;
  const dispute = dr.year != null ? profile.dispute?.byYear[dr.year] : undefined;

  return (
    <>
      <div className="intro">
        <h2>
          {state.name}
          {resolvedScope.year ? <span className="intro-year"> · {schoolYear(resolvedScope.year)}</span> : null}
        </h2>
        <p>
          Federal special-education data{isNational ? " (50 states + DC)" : ""}, drawn from the IDEA Section 618
          collections. Each card notes its collection and school year.
        </p>
      </div>

      {childCount ? (
        <Card
          id="served"
          title="Students served under IDEA"
          caption="Children ages 6–21 with an IEP, by the federal child-count collection."
          source={src("Child Count & Educational Environments", cc.year!)}
          {...cc.cardProps}
        >
          <Headline
            value={childCount.totalServed}
            unit={`students served in ${state.name}`}
            secondary={
              childCount.identificationRate != null
                ? `${pct(childCount.identificationRate)} of public-school enrollment`
                : null
            }
          />
          {childCount.enrollmentYear != null ? (
            <EnrollmentYearNote ideaYear={cc.year!} ccdYear={childCount.enrollmentYear} />
          ) : null}

          <Peers series={series} collection="child-count-environments" jurisdictions={jurisdictions} year={cc.year} />

          <div className="split cols-2" style={{ marginTop: 18 }}>
            <div>
              <h4 className="sub-head">By disability category</h4>
              {childCount.byCategory.length ? (
                <BarChart
                  rows={childCount.byCategory.slice(0, 10).map((c) => ({
                    label: disabilityName(c.disability),
                    value: c.value,
                    display: `${fmt(c.value)} · ${pct(c.share)}`,
                  }))}
                />
              ) : (
                <MissingBreakdownNote what="The breakdown by disability category" />
              )}
            </div>
            <div>
              <h4 className="sub-head">Where students are taught (LRE)</h4>
              <BarChart
                alt
                rows={childCount.byEnvironment
                  .slice(0, 6)
                  .map((e) => ({ label: environmentLabel(e.environment), value: e.value, display: pct(e.share) }))}
              />
            </div>
          </div>

          <Trend
            series={series}
            metricId="identification_rate"
            jurisdictions={jurisdictions}
            caption="Students served as a share of enrollment, over time"
          />
        </Card>
      ) : null}

      {exiting ? (
        <Card
          id="exiting"
          title="How students leave special education"
          caption="Students ages 14–21 who exited, by reason. Graduation and dropout are shares of all who left school."
          source={src("Exiting", ex.year!)}
          {...ex.cardProps}
        >
          <div className="stat-grid">
            <Stat num={pct(exiting.graduationRateRegular)} label="Graduate with a regular diploma" />
            <Stat num={pct(exiting.dropoutRate)} label="Drop out" gap />
            <Stat num={fmt(exiting.totalLeavers)} label="Total who left school" />
          </div>

          <Peers series={series} collection="exiting" jurisdictions={jurisdictions} year={ex.year} />

          <div className="split" style={{ marginTop: 18 }}>
            <BarChart
              rows={exiting.byReason.map((r) => ({
                label: exitReasonName(r.reason),
                value: r.value ?? 0,
                display: r.suppressed ? "withheld" : `${fmt(r.value)} · ${pct(r.share)}`,
              }))}
            />
          </div>

          <Trend
            series={series}
            metricId="graduation_rate"
            jurisdictions={jurisdictions}
            caption="Regular-diploma graduation rate over time"
          />
        </Card>
      ) : null}

      {discipline ? (
        <Card
          id="discipline"
          title="Disciplinary removals"
          caption="Removals of children with disabilities: suspensions, expulsions, and removals to alternative settings."
          source={src("Discipline", di.year!)}
          {...di.cardProps}
        >
          <div className="stat-grid">
            <Stat num={fmt(discipline.removalsTotal)} label="Total disciplinary removals" />
            <Stat num={fmt1(discipline.removalsPer1000Served)} label="Per 1,000 students served" />
            <Stat num={fmt(discipline.ossMoreThan10Days)} label="Out-of-school suspensions > 10 days" />
            <Stat num={fmt(discipline.ossTenDaysOrLess)} label="Out-of-school suspensions ≤ 10 days" />
          </div>
          {di.year === 2021 ? <CovidDisciplineNote /> : null}

          <Peers series={series} collection="discipline" jurisdictions={jurisdictions} year={di.year} />

          <Trend
            series={series}
            metricId="removals_per_1000_served"
            jurisdictions={jurisdictions}
            caption="Disciplinary removals per 1,000 students served, over time"
          />
        </Card>
      ) : null}

      {personnel ? (
        <Card
          id="personnel"
          title="Special-education workforce"
          caption="Full-time-equivalent staff serving students with disabilities."
          source={src("Personnel", pe.year!)}
          {...pe.cardProps}
        >
          <div className="stat-grid">
            <Stat num={fmt(personnel.specialEducationTeachers)} label="Special-education teachers (FTE)" />
            <Stat num={fmt1(personnel.studentsPerSpedTeacher)} label="Students served per teacher" />
            <Stat num={fmt(personnel.paraprofessionals)} label="Paraprofessionals (FTE)" />
            <Stat num={fmt(personnel.totalFte)} label="Total special-ed staff (FTE)" />
          </div>

          <Peers series={series} collection="personnel" jurisdictions={jurisdictions} year={pe.year} />

          <div className="split" style={{ marginTop: 18 }}>
            <BarChart
              alt
              rows={personnel.byType
                .slice(0, 8)
                .map((t) => ({ label: personnelTypeName(t.type), value: t.fte, display: fmt1(t.fte) }))}
            />
          </div>
        </Card>
      ) : null}

      {dispute ? (
        <Card
          id="dispute"
          title="Dispute resolution"
          caption="Formal disagreements between families and schools, resolved under IDEA's procedures."
          source={src("Dispute Resolution", dr.year!)}
          {...dr.cardProps}
        >
          <div className="stat-grid">
            <Stat num={fmt(dispute.writtenComplaintsTotal)} label="Written state complaints" />
            <Stat num={fmt(dispute.mediationsHeldTotal)} label="Mediations held" />
            <Stat num={fmt(dispute.dueProcessComplaintsTotal)} label="Due-process complaints" />
            <Stat num={fmt(dispute.dueProcessHearingsTotal)} label="Due-process hearings" />
          </div>

          <Peers series={series} collection="dispute-resolution" jurisdictions={jurisdictions} year={dr.year} />

          <DataNote>
            Filing rates vary enormously between states and are concentrated in a few. A high count can mean more
            disagreement, or simply that families know the process exists.
          </DataNote>
        </Card>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------

/** This card's headline metric, held against the other selected jurisdictions. */
function Peers({
  series,
  collection,
  jurisdictions,
  year,
}: {
  series: Series | null;
  collection: string;
  jurisdictions: string[];
  year: number | null;
}) {
  if (!series || year == null) return null;
  const metric = metricById(series, HEADLINE_METRIC[collection] ?? null);
  if (!metric) return null;
  return <ComparisonRow series={series} metric={metric} jurisdictions={jurisdictions} year={year} />;
}

/** One metric over every available year, one line per selected jurisdiction. */
function Trend({
  series,
  metricId,
  jurisdictions,
  caption,
}: {
  series: Series | null;
  metricId: string;
  jurisdictions: string[];
  caption: string;
}) {
  if (!series) return null;
  const metric = metricById(series, metricId);
  if (!metric) return null;

  const lines = jurisdictions.map((fips, i) => ({
    label: series.jurisdictions.find((j) => j.fips === fips)?.usps ?? fips,
    points: trendOf(series, metricId, fips),
    tone: i + 1,
  }));

  return (
    <div style={{ marginTop: 14 }}>
      <TrendChart
        series={lines}
        showArea={lines.length === 1}
        format={(v) => formatMetric(v, metric.unit)}
        caption={caption}
      />
    </div>
  );
}

function Stat({ num, label, gap = false }: { num: string; label: string; gap?: boolean }) {
  return (
    <div className="stat">
      <div className={"num" + (gap ? " gap" : "")}>{num}</div>
      <div className="lbl">{label}</div>
    </div>
  );
}

function Headline({
  value,
  unit,
  secondary,
}: {
  value: number | null;
  unit: string;
  secondary?: string | null;
}) {
  return (
    <div className="headline">
      <span className="big">{fmt(value)}</span>
      <span className="big-label">
        {unit}
        {secondary ? <span className="big-secondary">{secondary}</span> : null}
      </span>
    </div>
  );
}
