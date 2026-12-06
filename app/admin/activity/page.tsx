import { Suspense } from "react";
import { listActivity, listUsers } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import Link from "next/link";
import { FilterForm } from "../../filter-form";
import { DateRangePill, fmtTime, muted, one, page, Pager, pillOn, pillSelect, smallButton, Table, PageHead } from "../../ui";

export const metadata = { title: "Activity · Prospect report" };

const ACTIONS = ["auth.", "business.", "analysis.", "brand_profile.", "meeting.", "creator.", "outreach.", "proposal.", "user."];

export default function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  return (
    <main className={page}>
      <PageHead title="Activity" sub="Every action by every member, newest first." />
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Log searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Log({ searchParams }: { searchParams: PageProps<"/admin/activity">["searchParams"] }) {
  const me = await pageAdmin();
  const sp = await searchParams;
  const params = Object.fromEntries(["userId", "action", "from", "to"].map((k) => [k, one(sp[k])]).filter(([, v]) => v));
  const [log, users] = await Promise.all([listActivity(me, { ...params, page: one(sp.page) }), listUsers(me)]);
  return (
    <div className="mt-6">
      <FilterForm action="/admin/activity" className="mb-4 flex flex-wrap items-center gap-2.5">
        <label>
          <span className="sr-only">Member</span>
          <select name="userId" defaultValue={params.userId ?? ""} className={`${pillSelect} ${params.userId ? pillOn : ""}`}>
            <option value="">Everyone</option>
            {users.map((u) => (
              <option key={String(u._id)} value={String(u._id)}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Action type</span>
          <select name="action" defaultValue={params.action ?? ""} className={`${pillSelect} ${params.action ? pillOn : ""}`}>
            <option value="">All actions</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a.slice(0, -1).replace("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <DateRangePill from={params.from} to={params.to} />
        {Object.keys(params).length > 0 && (
          <Link href="/admin/activity" className={`${smallButton} border-transparent text-muted`}>
            Clear
          </Link>
        )}
        <span className={`ml-auto text-sm ${muted}`}>{log.total} entries</span>
      </FilterForm>
      <Table head={["When", "Member", "Action", "What happened", "IP"]} minWidth={900}>
        {log.items.map((a) => {
          const u = a.userId as unknown as { name?: string } | null;
          return (
            <tr key={String(a._id)}>
              <td className={`whitespace-nowrap tabular-nums ${muted}`}>{fmtTime(a.createdAt)}</td>
              <td>{u?.name ?? "–"}</td>
              <td>
                <span className="rounded-full bg-vt px-2.5 py-0.5 text-xs font-medium text-vtx">{a.action}</span>
              </td>
              <td>
                {a.businessId ? (
                  <a href={`/businesses/${a.businessId}?tab=activity`} className="hover:underline">
                    {a.summary}
                  </a>
                ) : (
                  a.summary
                )}
              </td>
              <td className={`text-xs ${muted}`}>{a.ip ?? "–"}</td>
            </tr>
          );
        })}
      </Table>
      <Pager path="/admin/activity" params={params} page={log.page} pages={log.pages} total={log.total} />
    </div>
  );
}
