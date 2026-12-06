import { Suspense } from "react";
import { CREATOR_STATUSES } from "@/lib/models";
import { statusLabel } from "@/lib/pipeline";
import { pipelineAnalytics } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { card, Kpi, muted, page, PageHead, Table } from "../ui";

export const metadata = { title: "Analytics · Prospect report" };

const CREATOR_LABEL: Record<string, string> = {
  requested: "Requested",
  with_data_team: "With data team",
  added: "Added",
  contacted: "Contacted",
  interested: "Interested",
  confirmed: "Confirmed",
};

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });

export default function AnalyticsPage() {
  return (
    <main className={`${page} grid gap-6`}>
      <PageHead title="Pipeline analytics" sub="Where your businesses sit, how many entered each stage per month, and the creator-outreach funnel." />
      <Suspense fallback={<p className={muted}>Crunching the numbers…</p>}>
        <View />
      </Suspense>
    </main>
  );
}

async function View() {
  const me = await pageActor();
  const a = await pipelineAnalytics(me);
  const won = a.byStatus.find((s) => s.status === "won")?.n ?? 0;
  const active = a.byStatus.filter((s) => !["won", "lost"].includes(s.status)).reduce((n, s) => n + s.n, 0);
  // Only the business stages that actually appear in the monthly history, in pipeline order, so the table stays narrow.
  const monthStatuses = a.byStatus.map((s) => s.status).filter((st) => a.enteredByMonth.some((m) => m.counts[st]));

  return (
    <div className="grid gap-6">
      <section className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
        <Kpi label="Businesses" value={a.total} hint="not deleted" />
        <Kpi label="Active in pipeline" value={active} hint="excludes won & lost" />
        <Kpi label="Won" value={won} tone={won ? "ok" : undefined} />
        <Kpi label="In outreach" value={a.creatorFunnel.reduce((n, s) => n + s.n, 0)} hint="creators shortlisted" />
      </section>

      <section className={`${card} grid gap-3`}>
        <h2 className="text-lg font-semibold">Businesses by stage</h2>
        <Table head={["Stage", "Count"]} minWidth={360}>
          {a.byStatus.map((s) => (
            <tr key={s.status}>
              <td>{statusLabel(s.status)}</td>
              <td className="tabular-nums">{s.n || "–"}</td>
            </tr>
          ))}
        </Table>
      </section>

      <section className={`${card} grid gap-3`}>
        <h2 className="text-lg font-semibold">Entered each stage, by month</h2>
        <p className={`text-sm ${muted}`}>How many businesses moved into each stage in a month — e.g. how many were contacted / scheduled in December 2026.</p>
        {a.enteredByMonth.length === 0 ? (
          <p className={`text-sm ${muted}`}>No status changes recorded yet.</p>
        ) : (
          <Table head={["Month", ...monthStatuses.map(statusLabel)]} minWidth={640}>
            {a.enteredByMonth.map((m) => (
              <tr key={m.month}>
                <td className="font-medium">{monthLabel(m.month)}</td>
                {monthStatuses.map((st) => (
                  <td key={st} className="tabular-nums">
                    {m.counts[st] || "–"}
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section className={`${card} grid gap-3`}>
        <h2 className="text-lg font-semibold">Creator outreach funnel</h2>
        <Table head={["Stage", "Creators"]} minWidth={360}>
          {CREATOR_STATUSES.map((st) => (
            <tr key={st}>
              <td>{CREATOR_LABEL[st]}</td>
              <td className="tabular-nums">{a.creatorFunnel.find((s) => s.status === st)?.n || "–"}</td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
