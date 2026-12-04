import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE } from "@/lib/pipeline";
import { listBusinesses, listUsers } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { button, card, Flash, Initial, fmtDate, ghostButton, input, label, muted, one, page, Pager, StatusBadge, Table } from "../ui";

export const metadata = { title: "Businesses · Prospect report" };

type SP = PageProps<"/businesses">["searchParams"];

export default function BusinessesPage({ searchParams }: PageProps<"/businesses">) {
  return (
    <main className={`${page} grid gap-8`}>
      <Suspense fallback={<p className={muted}>Loading…</p>}>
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
    <>
      <section className={`${card} flex flex-col items-center gap-6 bg-linear-to-b from-vt2 to-card to-70% px-5 py-10 text-center sm:px-12`}>
        <span className="rounded-full bg-vt px-3 py-0.5 text-xs font-medium text-vtx">Prospect Studio</span>
        <div className="grid gap-3">
          <h1 className="mx-auto max-w-[18ch] text-3xl font-semibold tracking-tight sm:text-[42px] sm:leading-tight">Know the business before the first call</h1>
          <p className="mx-auto max-w-[58ch] text-muted">
            Enter a business&apos;s Instagram handle. We find what content works for them and up to 3 competitors, and list the creators they tag. Every
            result is saved.
          </p>
        </div>
        <form
          action={addBusiness}
          className="flex w-full max-w-3xl flex-wrap gap-2 rounded-[28px] border-[1.5px] border-v bg-card p-2 text-left shadow-[0_8px_30px_rgba(65,25,244,.12)]"
        >
          <label className="flex flex-[1_1_200px] items-center gap-1 pl-3">
            <span className="sr-only">Business Instagram handle</span>
            <span aria-hidden="true" className="text-muted">
              @
            </span>
            <input name="brand" placeholder="business handle" required className="h-11 w-full bg-transparent outline-none placeholder:text-muted" />
          </label>
          <label className="flex flex-[2_1_240px] items-center border-line pl-3 sm:border-l">
            <span className="sr-only">Competitors, up to 3</span>
            <input name="competitors" placeholder="competitors: rival1, rival2, rival3" className="h-11 w-full bg-transparent outline-none placeholder:text-muted" />
          </label>
          <button className={`${button} h-12 px-7 max-sm:w-full`}>Analyse business →</button>
        </form>
        <Flash error={sp.error} />
      </section>

      <section className="grid gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{isAdmin ? "All businesses" : "Your businesses"}</h2>
          <span className={`text-sm ${muted}`}>{list.total} total</span>
        </div>
        <form className={`${card} grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6 lg:items-end`}>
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
          <button className={ghostButton}>Filter</button>
        </form>

        {list.items.length === 0 ? (
          <p className={`${card} p-10 text-center text-sm ${muted}`}>No businesses match.</p>
        ) : (
          <Table head={["Business", "Website", "Niche", "Status", ...(isAdmin ? ["Added by"] : []), "Added", "Last updated", "Meetings", "Next follow-up"]} minWidth={960}>
            {list.items.map((b) => {
              const owner = b.ownerId as unknown as { name?: string } | null;
              return (
                <tr key={String(b._id)} className={b.deletedAt ? "opacity-60" : ""}>
                  <td>
                    <Link href={`/businesses/${b._id}`} className="flex items-center gap-3 hover:text-vtx">
                      <Initial name={b.name || b.brand} />
                      <span>
                        <span className="block font-medium">{b.name || `@${b.brand}`}</span>
                        <span className={`text-xs ${muted}`}>
                          @{b.brand}
                          {b.deletedAt && " · deleted"}
                        </span>
                      </span>
                    </Link>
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
    </>
  );
}
