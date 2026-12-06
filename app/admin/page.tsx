import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE } from "@/lib/pipeline";
import { dashboard } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { Initial, Kpi, muted, page, PageHead, Table } from "../ui";

export const metadata = { title: "Dashboard · Prospect report" };

export default function AdminDashboard() {
  return (
    <main className={page}>
      <PageHead title="Dashboard" sub="Live businesses per member and status, creators confirmed and proposals sent." />
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Counts />
      </Suspense>
    </main>
  );
}

async function Counts() {
  const { rows, totals } = await dashboard(await pageAdmin());
  return (
    <div className="mt-6 grid gap-6">
      <section className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
        <Kpi label="Live businesses" value={rows.reduce((t, r) => t + r.businesses, 0)} hint={`across ${rows.length} accounts`} />
        <Kpi label="Won" value={totals.won ?? 0} tone="ok" hint={`${totals.lost ?? 0} lost · ${totals.on_hold ?? 0} on hold`} />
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
              <Link href={`/businesses?ownerId=${r.user._id}`} className="hover:underline">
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
              <Link href={`/businesses?status=${s.id}`} className="hover:underline">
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
