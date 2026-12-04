import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE } from "@/lib/pipeline";
import { listBusinesses, listUsers } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { button, Flash, fmtDate, input, label, muted, one, Pager, StatusBadge, Table } from "../ui";

export const metadata = { title: "Businesses · Prospect report" };

type SP = PageProps<"/businesses">["searchParams"];

export default function BusinessesPage({ searchParams }: PageProps<"/businesses">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Businesses</h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">
        Add a business by its Instagram handle. The analysis runs straight away and every result is saved.
      </p>
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function List({ searchParams }: { searchParams: SP }) {
  const me = await pageActor();
  const isAdmin = me.role === "super_admin";
  const sp = await searchParams;
  const params = Object.fromEntries(["q", "status", "from", "to", "ownerId", "sort"].map((k) => [k, one(sp[k])]).filter(([, v]) => v));
  const [list, users] = await Promise.all([
    listBusinesses(me, { ...params, page: one(sp.page) }).catch(() => ({ items: [], total: 0, page: 1, pages: 1 })),
    isAdmin ? listUsers(me) : Promise.resolve([]),
  ]);

  return (
    <div className="mt-6 grid gap-8">
      <form action={addBusiness} className="grid gap-3 rounded-lg border border-zinc-200 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end dark:border-zinc-800">
        <div className="sm:col-span-3">
          <Flash error={sp.error} />
        </div>
        <label className={label}>
          Business Instagram handle
          <input name="brand" placeholder="brandname" required className={input} />
        </label>
        <label className={label}>
          Competitors (up to 3)
          <input name="competitors" placeholder="rival1, rival2, rival3" className={input} />
        </label>
        <button className={button}>Add and analyse</button>
      </form>

      <section>
        <form className="mb-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
          <label className={`${label} lg:col-span-2`}>
            Search name, handle or website
            <input name="q" defaultValue={params.q} className={input} />
          </label>
          <label className={label}>
            Status
            <select name="status" defaultValue={params.status ?? ""} className={input}>
              <option value="">Any</option>
              {PIPELINE.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
              {isAdmin && <option value="deleted">Deleted</option>}
            </select>
          </label>
          <label className={label}>
            Added from
            <input type="date" name="from" defaultValue={params.from} className={input} />
          </label>
          <label className={label}>
            Added to
            <input type="date" name="to" defaultValue={params.to} className={input} />
          </label>
          {isAdmin && (
            <label className={label}>
              Member
              <select name="ownerId" defaultValue={params.ownerId ?? ""} className={input}>
                <option value="">Everyone</option>
                {users.map((u) => (
                  <option key={String(u._id)} value={String(u._id)}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={label}>
            Sort by
            <select name="sort" defaultValue={params.sort ?? ""} className={input}>
              <option value="">Last updated</option>
              <option value="created">Date added</option>
            </select>
          </label>
          <button className={button}>Filter</button>
        </form>

        {list.items.length === 0 ? (
          <p className={`text-sm ${muted}`}>No businesses match.</p>
        ) : (
          <Table head={["Business", "Website", "Niche", "Status", ...(isAdmin ? ["Added by"] : []), "Added", "Last updated", "Meetings", "Next follow-up"]} minWidth={960}>
            {list.items.map((b) => {
              const owner = b.ownerId as unknown as { name?: string } | null;
              return (
                <tr key={String(b._id)} className={b.deletedAt ? "opacity-60" : ""}>
                  <td>
                    <Link href={`/businesses/${b._id}`} className="font-medium hover:underline">
                      {b.name || `@${b.brand}`}
                    </Link>
                    <div className={`text-xs ${muted}`}>
                      @{b.brand}
                      {b.deletedAt && " · deleted"}
                    </div>
                  </td>
                  <td className="max-w-48 truncate">{b.website || "–"}</td>
                  <td className="max-w-48 truncate">{b.niche || "–"}</td>
                  <td>
                    <StatusBadge status={b.status} />
                  </td>
                  {isAdmin && <td>{owner?.name ?? "–"}</td>}
                  <td className="tabular-nums">{fmtDate(b.createdAt)}</td>
                  <td className="tabular-nums">{fmtDate(b.updatedAt)}</td>
                  <td className="tabular-nums">{b.meetingCount}</td>
                  <td className="tabular-nums">{fmtDate(b.nextFollowUpDate)}</td>
                </tr>
              );
            })}
          </Table>
        )}
        <Pager path="/businesses" params={params} page={list.page} pages={list.pages} total={list.total} />
      </section>
    </div>
  );
}
