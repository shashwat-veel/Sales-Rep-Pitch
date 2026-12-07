import Link from "next/link";
import { Suspense } from "react";
import { FOLLOW_UPS, PIPELINE, statusLabel } from "@/lib/pipeline";
import { listBusinesses, listUsers, pipelineSummary } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { FilterForm } from "../filter-form";
import { button, card, DateRangePill, Kpi, STAGE_COLOR, Flash, fmtDate, Icon, Initial, label, muted, one, page, Pager, pill, pillOn, pillSelect, smallButton, Table } from "../ui";

export const metadata = { title: "Businesses · Prospect report" };

type SP = PageProps<"/businesses">["searchParams"];

export default function BusinessesPage({ searchParams }: PageProps<"/businesses">) {
  return (
    <main className={`${page} grid gap-10`}>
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
  const params = Object.fromEntries(["q", "status", "followUp", "from", "to", "ownerId", "sort"].map((k) => [k, one(sp[k])]).filter(([, v]) => v));
  const [list, users, sum] = await Promise.all([
    listBusinesses(me, { ...params, page: one(sp.page) }).catch(() => ({ items: [], total: 0, page: 1, pages: 1 })),
    isAdmin ? listUsers(me) : Promise.resolve([]),
    pipelineSummary(me),
  ]);

  const view = one(sp.view) === "table" ? "table" : "board";
  const pagerParams = view === "table" ? { ...params, view } : params;
  const viewHref = (v: string) => `/businesses?${new URLSearchParams(v === "table" ? { ...params, view: v } : params)}`;
  const filtered = Object.keys(params).length > 0;
  const keep: Record<string, string> = view === "table" ? { view } : {};
  const notOwner: Record<string, string> = Object.fromEntries(Object.entries(params).filter(([k]) => k !== "ownerId")) as Record<string, string>;
  const mine = params.ownerId === me.id;

  return (
    <>
      <section id="new" className={`${card} flex scroll-mt-24 flex-col items-center gap-[22px] overflow-hidden bg-(image:--hero) px-5 py-[clamp(28px,6vw,64px)] text-center sm:px-12`}>
        <span className={`${pill} bg-vt text-vtx`}>
          <Icon name="spark" size={13} />
          Business research
        </span>
        <h1 className="max-w-[22ch] text-balance text-[clamp(30px,4.6vw,50px)] font-bold tracking-[-.03em]">
          Know the business. <em className="text-em not-italic">Pitch with confidence.</em>
        </h1>
        <p className="max-w-[66ch] text-base text-muted">
          Discover what&apos;s working, where competitors stand, and opportunities worth pitching.
        </p>
        <form action={addBusiness} className="grid w-full max-w-[720px] gap-4 text-left">
          <label className={label}>
            <span>
              Business Instagram <span className="font-semibold text-bad">*</span>
            </span>
            <span className={fbox}>
              <Icon name="insta" className="text-muted" />
              <input name="brand" placeholder="@businessname" required autoComplete="off" spellCheck={false} className="min-h-[52px] w-full bg-transparent text-base outline-none" />
            </span>
          </label>
          <label className={label}>
            <span>
              Competitor Instagram accounts <span className="font-normal text-muted">· Optional · Up to 3</span>
            </span>
            <span className={fbox}>
              <Icon name="insta" className="text-muted" />
              <input name="competitors" placeholder="@competitor1, @competitor2" autoComplete="off" spellCheck={false} className="min-h-[52px] w-full bg-transparent text-base outline-none" />
            </span>
            <span className="text-xs font-normal text-muted">Enter Instagram usernames or profile links, separated by commas.</span>
          </label>
          <div className="flex justify-end">
            <button className={`${button} min-h-[52px] px-[30px] max-sm:w-full`}>
              Analyze business <Icon name="arrow" />
            </button>
          </div>
        </form>
        <Flash error={sp.error} />
      </section>

      <section className="grid gap-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-60 flex-1">
            <h2 className="text-[28px] font-semibold">Sales pipeline</h2>
            <p className={`mt-1 ${muted}`}>Track each business from initial research to joining Veel.</p>
          </div>
          <a href="#new" className={`${button} min-h-11 px-5`}>
            <Icon name="plus" size={16} /> Add lead
          </a>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
          <Kpi label="Total leads" value={sum.total} />
          <Kpi label="Active leads" value={sum.active} />
          <Kpi label="Joined Veel" value={sum.joined} />
          <Kpi label="Follow-ups due" value={sum.due} hint={sum.due ? "today or overdue" : undefined} tone="w" />
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-line">
          {isAdmin && (
            <nav aria-label="Whose leads" className="flex gap-1">
              {(
                [
                  ["All leads", { ...notOwner, ...keep }, !params.ownerId],
                  ["My leads", { ...notOwner, ownerId: me.id, ...keep }, mine],
                ] as const
              ).map(([text, q, on]) => (
                <Link
                  key={text}
                  href={`/businesses?${new URLSearchParams(q)}`}
                  aria-current={on ? "page" : undefined}
                  className={`-mb-px border-b-2 px-3 py-2.5 text-[15px] font-medium ${on ? "border-v text-ink" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {text}
                </Link>
              ))}
            </nav>
          )}
          <span className="flex-1" />
          <div className="pb-2">
            <div role="group" aria-label="Choose view" className="inline-flex rounded-full border border-line2 bg-sunk p-[3px]">
              {(
                [
                  ["board", "Board", "board"],
                  ["table", "Table", "list"],
                ] as const
              ).map(([v, text, icon]) => (
                <Link
                  key={v}
                  href={viewHref(v)}
                  aria-current={view === v ? "true" : undefined}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium ${view === v ? "bg-card text-ink shadow-sh" : "text-muted"}`}
                >
                  <Icon name={icon} size={15} />
                  {text}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <FilterForm action="/businesses" className="flex flex-wrap items-center gap-2.5">
          {view === "table" && <input type="hidden" name="view" value="table" />}
          <label className="flex min-h-12 w-full items-center gap-2.5 rounded-2xl border border-line2 bg-card px-4 focus-within:border-v focus-within:ring-4 focus-within:ring-ring">
            <Icon name="search" size={16} className="text-muted" />
            <span className="sr-only">Search name, handle or website</span>
            <input name="q" defaultValue={params.q} placeholder="Search business or @username" className="min-h-[38px] w-full bg-transparent text-[15px] outline-none" />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <select name="status" defaultValue={params.status ?? ""} className={`${pillSelect} ${params.status ? pillOn : ""}`}>
              <option value="">All stages</option>
              <option value="active">Active leads</option>
              <optgroup label="Stage">
                {PIPELINE.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </optgroup>
              {isAdmin && <option value="deleted">Deleted</option>}
            </select>
          </label>
          {isAdmin && (
            <label>
              <span className="sr-only">Member</span>
              <select name="ownerId" defaultValue={params.ownerId ?? ""} className={`${pillSelect} ${params.ownerId ? pillOn : ""}`}>
                <option value="">All sales reps</option>
                {users.map((u) => (
                  <option key={String(u._id)} value={String(u._id)}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="sr-only">Sort by</span>
            <select name="sort" defaultValue={params.sort ?? ""} className={`${pillSelect} ${params.sort ? pillOn : ""}`}>
              <option value="">Recently updated</option>
              <option value="created">Recently added</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Follow-up</span>
            <select name="followUp" defaultValue={params.followUp ?? ""} className={`${pillSelect} ${params.followUp ? pillOn : ""}`}>
              <option value="">All follow-ups</option>
              {FOLLOW_UPS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <DateRangePill label="Date added" from={params.from} to={params.to} />
          {filtered && (
            <Link href={view === "table" ? "/businesses?view=table" : "/businesses"} className={`${smallButton} border-transparent text-muted`}>
              Clear
            </Link>
          )}
        </FilterForm>

        {list.items.length === 0 ? (
          <div className={`${card} grid justify-items-center gap-3 p-10 text-center`}>
            <p className={`text-sm ${muted}`}>{filtered ? "No leads match these filters." : "No leads yet. Add your first one above."}</p>
          </div>
        ) : view === "board" ? (
          <Board items={list.items} />
        ) : (
          <Table head={["Business", "Stage", ...(isAdmin ? ["Owner"] : []), "Website", "Niche", "Meetings", "Next follow-up", "Last update"]} minWidth={isAdmin ? 1000 : 900}>
            {list.items.map((b) => {
              const owner = b.ownerId as unknown as { name?: string } | null;
              return (
                <tr key={String(b._id)} className={b.deletedAt ? "opacity-60" : ""}>
                  <td>
                    <Link href={`/businesses/${b._id}`} className="group flex items-center gap-2.5">
                      <Initial name={b.name || b.brand} size={34} />
                      <span>
                        <span className="block font-semibold group-hover:text-vtx">{b.name || `@${b.brand}`}</span>
                        <span className={`text-xs ${muted}`}>
                          @{b.brand}
                          {b.deletedAt && " · deleted"}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <Stage status={b.status} />
                  </td>
                  {isAdmin && <td className="text-[13px]">{owner?.name ?? "–"}</td>}
                  <td className="max-w-48 truncate text-[13px]">{b.website || "–"}</td>
                  <td className="max-w-48 truncate text-[13px]">{b.niche || "–"}</td>
                  <td className="tabular-nums">{b.meetingCount || <span className={muted}>–</span>}</td>
                  <td className="tabular-nums text-[13px]">{b.nextFollowUpDate ? fmtDate(b.nextFollowUpDate) : <span className={muted}>None set</span>}</td>
                  <td className={`tabular-nums text-[13px] ${muted}`}>{fmtDate(b.updatedAt)}</td>
                </tr>
              );
            })}
          </Table>
        )}
        <Pager path="/businesses" params={pagerParams} page={list.page} pages={list.pages} total={list.total} />
      </section>
    </>
  );
}

const fbox = "flex min-h-14 items-center gap-2.5 rounded-2xl border-[1.5px] border-line2 bg-card px-4 transition focus-within:border-v focus-within:ring-4 focus-within:ring-ring";


function Stage({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] font-medium">
      <span className="size-2 rounded-full" style={{ background: STAGE_COLOR[status] }} />
      {statusLabel(status)}
    </span>
  );
}

type Item = Awaited<ReturnType<typeof listBusinesses>>["items"][number];

/** Kanban by stage, wrapping into rows. Shows the businesses on this page of results. */
function Board({ items }: { items: Item[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] items-start gap-3">
      {PIPELINE.map((st) => {
        const col = items.filter((b) => b.status === st.id);
        return (
          <section key={st.id} aria-label={st.label} className="flex flex-col gap-2.5 rounded-2xl bg-sunk p-3">
            <h3 className="flex items-center gap-2 px-1 text-sm font-semibold">
              <span className="size-2 rounded-full" style={{ background: STAGE_COLOR[st.id] }} />
              {st.label}
              {col.length > 3 && <span className="ml-auto text-xs font-normal text-muted">{col.length} · scroll</span>}
            </h3>
            {col.length === 0 ? (
              <div className="flex min-h-36 items-center justify-center rounded-[14px] border border-dashed border-line2 px-3.5 text-center text-sm text-muted">
                {st.empty}
              </div>
            ) : (
              // About three cards tall; longer stages scroll inside the column.
              <div className="-mr-1.5 grid max-h-[560px] gap-2.5 overflow-y-auto overscroll-contain pr-1.5 [scrollbar-width:thin]">
                {col.map((b) => {
                  const owner = b.ownerId as unknown as {
                    name?: string;
                  } | null;
                  return (
                    // The name link stretches over the card (after:inset-0); the menu sits above it.
                    <div
                      key={String(b._id)}
                      className={`relative flex flex-col gap-3 rounded-[14px] border border-line bg-card p-3.5 shadow-sh transition has-[a:hover]:border-v ${b.deletedAt ? "opacity-60" : ""}`}
                    >
                      <span className="flex items-start gap-2.5">
                        <Initial name={b.name || b.brand} size={36} />
                        <span className="min-w-0 flex-1">
                          <Link
                            href={`/businesses/${b._id}`}
                            className="block truncate text-[15px] leading-tight font-semibold after:absolute after:inset-0 after:rounded-[14px]"
                          >
                            {b.name || `@${b.brand}`}
                          </Link>
                          <span className="text-[13px] text-muted">@{b.brand}</span>
                        </span>
                        {b.deletedAt && <span className={`${pill} bg-badb text-bad`}>Deleted</span>}
                        <CardMenu id={String(b._id)} name={b.name || b.brand} />
                      </span>
                      <span className="grid gap-1">
                        <span className="text-xs text-muted">Next action</span>
                        <span className="text-sm font-medium">{st.next}</span>
                        {b.nextFollowUpDate && (
                          <span className="flex items-center gap-1.5 text-[13px] text-muted">
                            <Icon name="cal" size={13} />
                            {new Date(b.nextFollowUpDate).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              timeZone: "UTC",
                            })}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-2 border-t border-line pt-2.5 text-[13px] text-muted">
                        Assigned to {owner?.name?.split(" ")[0] ?? "–"}
                        {b.meetingCount > 0 && (
                          <span className={`${pill} ml-auto bg-vt text-vtx`}>
                            {b.meetingCount} meeting
                            {b.meetingCount > 1 ? "s" : ""}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Quick links from a pipeline card. A <details> menu: no client JS needed. */
function CardMenu({ id, name }: { id: string; name: string }) {
  const items: [string, string][] = [
    ["Open", ""],
    ["Change stage", "?tab=status"],
    ["Add meeting notes", "?tab=meetings"],
    ["View research", "?tab=outcomes"],
  ];
  return (
    <details data-menu className="relative z-10 shrink-0">
      <summary
        aria-label={`Actions for ${name}`}
        className="flex size-7 cursor-pointer list-none items-center justify-center rounded-full text-lg leading-none text-muted hover:bg-sunk hover:text-ink"
      >
        …
      </summary>
      <div className={`${card} absolute right-0 z-20 mt-1 grid w-48 p-1.5`}>
        {items.map(([text, q]) => (
          <Link key={text} href={`/businesses/${id}${q}`} className="rounded-lg px-3 py-2 text-sm hover:bg-sunk">
            {text}
          </Link>
        ))}
      </div>
    </details>
  );
}
