import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE } from "@/lib/pipeline";
import { dashboard } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { FilterForm } from "../filter-form";
import { DateRangePill, Initial, Kpi, muted, one, page, PageHead, smallButton, Table } from "../ui";

export const metadata = { title: "Dashboard · Prospect report" };

export default function AdminDashboard({ searchParams }: PageProps<"/admin">) {
  return (
    <main className={page}>
      <PageHead title="Dashboard" sub="Live businesses per member and status, creators confirmed and proposals sent." />
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Counts searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Counts({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const sp = await searchParams;
  const range = Object.fromEntries(["from", "to"].map((k) => [k, one(sp[k])]).filter(([, v]) => v));
  const { rows, totals } = await dashboard(await pageAdmin(), range);
  // Keep the period when drilling into the pipeline.
  const pipeline = (q: Record<string, string>) => `/businesses?${new URLSearchParams({ ...q, ...range })}`;
  return (
    <div className="mt-6 grid gap-6">
      <FilterForm action="/admin" className="flex flex-wrap items-center gap-2.5">
        <DateRangePill label="Period" from={range.from} to={range.to} />
        {(range.from || range.to) && (
          <>
            <Link href="/admin" className={`${smallButton} border-transparent text-muted`}>
              Clear
            </Link>
            <span className={`text-xs ${muted}`}>Businesses added, proposals sent and creators confirmed in this period.</span>
          </>
        )}
      </FilterForm>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
        <Kpi label={range.from || range.to ? "Businesses added" : "Live businesses"} value={rows.reduce((t, r) => t + r.businesses, 0)} hint={`across ${rows.length} accounts`} />
        <Kpi label="Joined Veel" value={totals.won ?? 0} tone="ok" hint={`${totals.lost ?? 0} not interested · ${totals.on_hold ?? 0} on hold`} />
        <Kpi label="Proposals sent" value={rows.reduce((t, r) => t + r.proposalsSent, 0)} />
        <Kpi label="Creators confirmed" value={rows.reduce((t, r) => t + r.creatorsConfirmed, 0)} tone="ok" />
      </section>
      <Table head={["Member", "Businesses", ...PIPELINE.map((s) => s.label), "Creators confirmed", "Proposals sent"]} minWidth={1100}>
        {rows.map((r) => (
          <tr key={String(r.user._id)}>
            <td>
              <Link href={`/admin/members/${r.user._id}`} className="group flex items-center gap-2.5 font-semibold whitespace-nowrap">
                <Initial name={r.user.name} size={28} round />
                <span className="group-hover:text-vtx">{r.user.name}</span>
              </Link>
              {r.user.status === "disabled" && <span className={`ml-1 text-xs ${muted}`}>(disabled)</span>}
            </td>
            <td className="tabular-nums font-medium">
              <Link href={pipeline({ ownerId: String(r.user._id) })} className="hover:underline">
                {r.businesses}
              </Link>
            </td>
            {PIPELINE.map((s) => (
              <td key={s.id} className={`tabular-nums ${r.byStatus[s.id] ? "" : muted}`}>
                {r.byStatus[s.id]}
              </td>
            ))}
            <td className="tabular-nums">{r.creatorsConfirmed}</td>
            <td className="tabular-nums">{r.proposalsSent}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td>All members</td>
          <td className="tabular-nums">{rows.reduce((t, r) => t + r.businesses, 0)}</td>
          {PIPELINE.map((s) => (
            <td key={s.id} className="tabular-nums">
              <Link href={pipeline({ status: s.id })} className="hover:underline">
                {totals[s.id]}
              </Link>
            </td>
          ))}
          <td className="tabular-nums">{rows.reduce((t, r) => t + r.creatorsConfirmed, 0)}</td>
          <td className="tabular-nums">{rows.reduce((t, r) => t + r.proposalsSent, 0)}</td>
        </tr>
      </Table>
    </div>
  );
}
