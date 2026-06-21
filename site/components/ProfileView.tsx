import { Card } from "./Card";
import { BarChart } from "./BarChart";
import { TrendChart } from "./TrendChart";
import {
  disabilityName,
  environmentLabel,
  exitReasonName,
  fmt,
  fmt1,
  pct,
  personnelTypeName,
  schoolYear,
} from "@/lib/format";
import type { Profile } from "@/lib/types";

const SOURCE = "U.S. Dept. of Education, IDEA Section 618 (OSEP)";
const src = (collection: string, year: number) => `${SOURCE} — ${collection}, ${schoolYear(year)}.`;

/** Year-over-year change of the last two reported values in a series. */
function yoy(series: { year: number; value: number | null }[]): { abs: number; rel: number } | null {
  const pts = series.filter((p) => p.value != null) as { year: number; value: number }[];
  if (pts.length < 2) return null;
  const a = pts[pts.length - 2].value;
  const b = pts[pts.length - 1].value;
  return { abs: b - a, rel: a ? (b - a) / a : 0 };
}

export function ProfileView({ profile }: { profile: Profile }) {
  const { state, childCount, exiting, discipline, personnel, dispute } = profile;
  const isNational = state.fips === "US";

  return (
    <>
      <div className="intro">
        <h2>{state.name}</h2>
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
          source={src("Child Count & Educational Environments", childCount.latestYear)}
        >
          <Headline value={childCount.totalServed} unit={`students served in ${state.name}`} series={childCount.totalServedByYear} />
          <div className="split cols-2" style={{ marginTop: 18 }}>
            <div>
              <h4 style={subHead}>By disability category</h4>
              <BarChart
                rows={childCount.byCategory
                  .slice(0, 10)
                  .map((c) => ({ label: disabilityName(c.disability), value: c.value }))}
              />
            </div>
            <div>
              <h4 style={subHead}>Where students are taught (LRE)</h4>
              <BarChart
                alt
                rows={childCount.byEnvironment
                  .slice(0, 6)
                  .map((e) => ({ label: environmentLabel(e.environment), value: e.value, display: pct(e.share) }))}
              />
            </div>
          </div>
        </Card>
      ) : null}

      {exiting ? (
        <Card
          id="exiting"
          title="How students leave special education"
          caption="Students ages 14–21 who exited, by reason. Graduation/dropout are shares of all who left school."
          source={src("Exiting", exiting.latestYear)}
        >
          <div className="stat-grid">
            <Stat num={pct(exiting.graduationRateRegular)} label="Graduate with a regular diploma" />
            <Stat num={pct(exiting.dropoutRate)} label="Drop out" gap />
            <Stat num={fmt(exiting.totalLeavers)} label="Total who left school" />
          </div>
          <div className="split" style={{ marginTop: 18 }}>
            <BarChart
              rows={exiting.byReason.map((r) => ({
                label: exitReasonName(r.reason),
                value: r.value ?? 0,
                display: `${fmt(r.value)} · ${pct(r.share)}`,
              }))}
            />
          </div>
          <div style={{ marginTop: 12 }}>
            <TrendChart
              points={exiting.graduationRateByYear.map((p) => ({ year: p.year, value: p.rate }))}
              format={(v) => pct(v)}
              caption="Regular-diploma graduation rate over time"
            />
          </div>
        </Card>
      ) : null}

      {discipline ? (
        <Card
          id="discipline"
          title="Disciplinary removals"
          caption="Removals of children with disabilities: suspensions, expulsions, and removals to alternative settings."
          source={src("Discipline", discipline.latestYear)}
        >
          <div className="stat-grid">
            <Stat num={fmt(discipline.removalsTotal)} label="Total disciplinary removals" />
            <Stat num={fmt(discipline.ossMoreThan10Days)} label="Out-of-school suspensions > 10 days" />
            <Stat num={fmt(discipline.ossTenDaysOrLess)} label="Out-of-school suspensions ≤ 10 days" />
          </div>
          <div style={{ marginTop: 14 }}>
            <TrendChart
              points={discipline.removalsTotalByYear}
              format={(v) => fmt(v)}
              caption="Total disciplinary removals over time"
            />
          </div>
        </Card>
      ) : null}

      {personnel ? (
        <Card
          id="personnel"
          title="Special-education workforce"
          caption="Full-time-equivalent staff serving students with disabilities."
          source={src("Personnel", personnel.latestYear)}
        >
          <div className="stat-grid">
            <Stat num={fmt(personnel.specialEducationTeachers)} label="Special-education teachers (FTE)" />
            <Stat num={fmt(personnel.paraprofessionals)} label="Paraprofessionals (FTE)" />
            <Stat num={fmt(personnel.totalFte)} label="Total special-ed staff (FTE)" />
          </div>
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
          source={src("Dispute Resolution", dispute.latestYear)}
        >
          <div className="stat-grid">
            <Stat num={fmt(dispute.writtenComplaintsTotal)} label="Written state complaints" />
            <Stat num={fmt(dispute.mediationsHeldTotal)} label="Mediations held" />
            <Stat num={fmt(dispute.dueProcessComplaintsTotal)} label="Due-process complaints" />
            <Stat num={fmt(dispute.dueProcessHearingsTotal)} label="Due-process hearings" />
          </div>
        </Card>
      ) : null}
    </>
  );
}

const subHead = { fontSize: 14, margin: "0 0 10px", color: "var(--muted)", fontWeight: 600 } as const;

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
  series,
}: {
  value: number | null;
  unit: string;
  series: { year: number; value: number | null }[];
}) {
  const change = yoy(series);
  return (
    <div className="headline">
      <span className="big">{fmt(value)}</span>
      <span className="big-label">
        {unit}
        {change ? (
          <>
            {" "}
            <span className={"delta " + (change.abs >= 0 ? "up" : "down")}>
              {change.abs >= 0 ? "▲" : "▼"} {pct(Math.abs(change.rel))} year over year
            </span>
          </>
        ) : null}
      </span>
    </div>
  );
}
