import { Suspense } from "react";
import { CREATOR_STATUSES } from "@/lib/models";
import { statusLabel } from "@/lib/pipeline";
import { pipelineAnalytics } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { Section } from "../report-view";
import { Kpi, muted, page, PageHead, STAGE_COLOR, Table } from "../ui";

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
    <main className={`${page} grid gap-6 [&>*]:min-w-0`}>
      <PageHead title="Pipeline analytics" sub="Where your businesses sit, how many entered each stage per month, and the creator-outreach funnel." />
      <Suspense fallback={<p className={muted}>Crunching the numbers…</p>}>
        <View />
      </Suspense>
    </main>
  );
}

/** One labelled bar per row; bar length is relative to the largest value. `note` goes under the count (e.g. a share). */
function Bars({ rows }: { rows: { key: string; label: string; n: number; color: string; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ol className="grid gap-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(120px,11rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="flex items-center gap-2 truncate font-medium">
            <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />
            {r.label}
          </span>
          <span className="h-2.5 overflow-hidden rounded-full bg-sunk">
            <span className="block h-full rounded-full" style={{ width: `${(r.n / max) * 100}%`, background: r.color, opacity: r.n ? 1 : 0 }} />
          </span>
          <span className="min-w-12 text-right tabular-nums">
            <b className={r.n ? "font-semibold" : "font-normal text-muted"}>{r.n || "–"}</b>
            {r.note && <span className="ml-1.5 text-xs text-muted">{r.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

const FUNNEL_COLOR = "#4119F4";

async function View() {
  const me = await pageActor();
  const a = await pipelineAnalytics(me);
  const won = a.byStatus.find((s) => s.status === "won")?.n ?? 0;
  const active = a.byStatus.filter((s) => !["won", "lost"].includes(s.status)).reduce((n, s) => n + s.n, 0);
  const inOutreach = a.creatorFunnel.reduce((n, s) => n + s.n, 0);
  // Only the business stages that actually appear in the monthly history, in pipeline order, so the table stays narrow.
  const monthStatuses = a.byStatus.map((s) => s.status).filter((st) => a.enteredByMonth.some((m) => m.counts[st]));

  return (
    // min-w-0 on grid children: a wide table must scroll inside its card, not stretch the page.
    <div className="grid gap-6 [&>*]:min-w-0">
      <section className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
        <Kpi label="Businesses" value={a.total} hint="not deleted" tone="muted" />
        <Kpi label="Active in pipeline" value={active} hint="excludes joined Veel and not interested" tone="muted" />
        <Kpi label="Joined Veel" value={won} hint={a.total ? `${Math.round((won / a.total) * 100)}% of businesses` : undefined} tone={won ? "ok" : "muted"} />
        <Kpi label="In outreach" value={inOutreach} hint="creators shortlisted" tone="muted" />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Section title="Businesses by stage" note="Where every live business sits right now.">
          <Bars rows={a.byStatus.map((s) => ({ key: s.status, label: statusLabel(s.status), n: s.n, color: STAGE_COLOR[s.status] ?? "#9D9AC6" }))} />
        </Section>
        <Section title="Creator outreach funnel" note="Shortlisted creators by outreach step. The share is of all shortlisted creators.">
          <Bars
            rows={CREATOR_STATUSES.map((st) => {
              const n = a.creatorFunnel.find((s) => s.status === st)?.n ?? 0;
              return { key: st, label: CREATOR_LABEL[st], n, color: FUNNEL_COLOR, note: inOutreach && n ? `${Math.round((n / inOutreach) * 100)}%` : undefined };
            })}
          />
        </Section>
      </div>

      <Section title="Entered each stage, by month" note="How many businesses reached each stage in a month. A business that has since moved on still counts in the stages it passed through; deleted businesses are left out.">
        {a.enteredByMonth.length === 0 ? (
          <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-4 text-center text-[13px] text-muted">No status changes recorded yet.</div>
        ) : (
          <Table flat head={["Month", ...monthStatuses.map(statusLabel)]} minWidth={Math.max(360, 130 + monthStatuses.length * 105)}>
            {a.enteredByMonth.map((m) => (
              <tr key={m.month}>
                <td className="font-medium whitespace-nowrap">{monthLabel(m.month)}</td>
                {monthStatuses.map((st) => (
                  <td key={st} className="tabular-nums">
                    {m.counts[st] ? (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="size-2 rounded-full" style={{ background: STAGE_COLOR[st] }} />
                        {m.counts[st]}
                      </span>
                    ) : (
                      <span className="text-muted">–</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}
