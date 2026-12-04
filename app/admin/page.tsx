import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE } from "@/lib/pipeline";
import { dashboard } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { muted, Table } from "../ui";

export const metadata = { title: "Dashboard · Prospect report" };

export default function AdminDashboard() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">Live businesses per member and status, creators confirmed and proposals sent.</p>
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Counts />
      </Suspense>
    </main>
  );
}

async function Counts() {
  const { rows, totals } = await dashboard(await pageAdmin());
  return (
    <div className="mt-6">
      <Table head={["Member", "Businesses", ...PIPELINE.map((s) => s.label), "Creators confirmed", "Proposals sent"]} minWidth={1100}>
        {rows.map((r) => (
          <tr key={String(r.user._id)}>
            <td>
              <Link href={`/admin/members/${r.user._id}`} className="font-medium hover:underline">
                {r.user.name}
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
