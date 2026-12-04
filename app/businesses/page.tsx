import Link from "next/link";
import { Suspense } from "react";
import { PIPELINE, statusLabel } from "@/lib/pipeline";
import { listBusinesses, listUsers } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { button, card, Flash, fmtDate, Icon, Initial, label, muted, one, page, Pager, pill, smallButton, smallInput, Table } from "../ui";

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
  const params = Object.fromEntries(["q", "status", "from", "to", "ownerId", "sort"].map((k) => [k, one(sp[k])]).filter(([, v]) => v));
  const [list, users] = await Promise.all([
    listBusinesses(me, { ...params, page: one(sp.page) }).catch(() => ({ items: [], total: 0, page: 1, pages: 1 })),
    isAdmin ? listUsers(me) : Promise.resolve([]),
  ]);

  const view = one(sp.view) === "table" ? "table" : "board";
  const pagerParams = view === "table" ? { ...params, view } : params;
  const viewHref = (v: string) => `/businesses?${new URLSearchParams(v === "table" ? { ...params, view: v } : params)}`;
  const filtered = Object.keys(params).some((k) => k !== "sort");

  return (
    <>
      <section id="new" className={`${card} flex scroll-mt-24 flex-col items-center gap-[22px] overflow-hidden bg-(image:--hero) px-5 py-[clamp(28px,6vw,64px)] text-center sm:px-12`}>
        <span className={`${pill} bg-vt text-vtx`}>
          <Icon name="spark" size={13} />
          Business research
        </span>
        <h1 className="max-w-[16ch] text-[clamp(30px,4.6vw,50px)] font-bold tracking-[-.03em]">
          Know the business <em className="text-em not-italic">before</em> the first call
        </h1>
        <p className="max-w-[56ch] text-base text-muted">
          Add their Instagram and up to 3 competitors. You&apos;ll see what works on their feed, where competitors beat them, and which creators they
          tag. Every result is saved.
        </p>
        <form action={addBusiness} className="grid w-full max-w-[720px] gap-4 text-left">
          <label className={label}>
            <span>
              Instagram account <span className="font-semibold text-bad">*</span>
            </span>
            <span className={fbox}>
              <Icon name="insta" className="text-muted" />
              <span className="text-base text-muted">@</span>
              <input name="brand" placeholder="business" required autoComplete="off" spellCheck={false} className="min-h-[52px] w-full bg-transparent text-base outline-none" />
            </span>
          </label>
          <label className={label}>
            <span>
              Competitors <span className="font-normal text-muted">· optional, up to 3</span>
            </span>
            <span className={fbox}>
              <Icon name="users" className="text-muted" />
              <input name="competitors" placeholder="rival1, rival2, rival3" autoComplete="off" spellCheck={false} className="min-h-[52px] w-full bg-transparent text-base outline-none" />
            </span>
            <span className="text-xs font-normal text-muted">Type handles like @rival or paste profile links, separated by commas.</span>
          </label>
          <div className="flex justify-end">
            <button className={`${button} min-h-[52px] px-[30px] max-sm:w-full`}>
              Start research <Icon name="arrow" />
            </button>
          </div>
        </form>
        <Flash error={sp.error} />
      </section>

      <section className="grid gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-60 flex-1">
            <h2 className="text-[28px] font-semibold">Pipeline</h2>
            <p className={`mt-1 ${muted}`}>
              {isAdmin ? "Every business your team is pitching" : "Every business you're pitching"}, from first research until they join Veel or say no.
            </p>
          </div>
          <span className={`text-sm ${muted}`}>{list.total} total</span>
        </div>

        <form className="flex flex-wrap items-center gap-2.5">
          {view === "table" && <input type="hidden" name="view" value="table" />}
          <label className="flex min-h-10 flex-[1_1_240px] items-center gap-2 rounded-full border border-line2 bg-card px-3.5 focus-within:border-v focus-within:ring-4 focus-within:ring-ring sm:max-w-[340px]">
            <Icon name="search" size={16} className="text-muted" />
            <span className="sr-only">Search name, handle or website</span>
            <input name="q" defaultValue={params.q} placeholder="Search name or @handle" className="min-h-[38px] w-full bg-transparent text-[15px] outline-none" />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <select name="status" defaultValue={params.status ?? ""} className={`${fsel} ${params.status ? fselOn : ""}`}>
              <option value="">All stages</option>
              {PIPELINE.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
              {isAdmin && <option value="deleted">Deleted</option>}
            </select>
          </label>
          {isAdmin && (
            <label>
              <span className="sr-only">Member</span>
              <select name="ownerId" defaultValue={params.ownerId ?? ""} className={`${fsel} ${params.ownerId ? fselOn : ""}`}>
                <option value="">All reps</option>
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
            <select name="sort" defaultValue={params.sort ?? ""} className={fsel}>
              <option value="">Last updated</option>
              <option value="created">Date added</option>
            </select>
          </label>
          <details className="relative">
            <summary className={`${fsel} flex cursor-pointer list-none items-center ${params.from || params.to ? fselOn : ""}`}>Date added</summary>
            <div className={`${card} absolute z-20 mt-2 grid w-64 gap-3 p-4`}>
              <label className={label}>
                From
                <input type="date" name="from" defaultValue={params.from} className={smallInput} />
              </label>
              <label className={label}>
                To
                <input type="date" name="to" defaultValue={params.to} className={smallInput} />
              </label>
            </div>
          </details>
          <button className={smallButton}>Apply</button>
          {filtered && (
            <Link href={view === "table" ? "/businesses?view=table" : "/businesses"} className={`${smallButton} border-transparent text-muted`}>
              Clear
            </Link>
          )}
          <span className="flex-1" />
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
        </form>

        {list.items.length === 0 ? (
          <div className={`${card} grid justify-items-center gap-3 p-10 text-center`}>
            <p className={`text-sm ${muted}`}>{filtered ? "No businesses match your search." : "No businesses yet. Research your first one above."}</p>
          </div>
        ) : view === "board" ? (
          <Board items={list.items} isAdmin={isAdmin} />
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
const fsel = "min-h-10 cursor-pointer rounded-full border border-line2 bg-card px-3.5 text-sm font-medium";
const fselOn = "border-v bg-vt text-vtx";

const STAGE_DOT: Record<string, string> = {
  new: "#9D9AC6",
  researching: "#4119F4",
  creators_lined_up: "#0E7490",
  proposal_sent: "#7A4B00",
  meeting_scheduled: "#B45309",
  negotiation: "#B4234A",
  won: "#15803D",
  lost: "#BE123C",
  on_hold: "#64637E",
};

function Stage({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] font-medium">
      <span className="size-2 rounded-full" style={{ background: STAGE_DOT[status] }} />
      {statusLabel(status)}
    </span>
  );
}

type Item = Awaited<ReturnType<typeof listBusinesses>>["items"][number];

/** Kanban by stage. Shows the businesses on this page of results. */
function Board({ items, isAdmin }: { items: Item[]; isAdmin: boolean }) {
  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[1960px] grid-cols-[repeat(9,minmax(210px,1fr))] gap-3">
        {PIPELINE.map((st) => {
          const col = items.filter((b) => b.status === st.id);
          return (
            <section key={st.id} aria-label={st.label} className="flex min-h-[320px] flex-col gap-2.5 rounded-2xl bg-sunk p-3">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                <span className="size-2 rounded-full" style={{ background: STAGE_DOT[st.id] }} />
                {st.label}
                <span className="ml-auto rounded-full bg-card px-2 text-xs leading-[22px]">{col.length}</span>
              </h3>
              {col.length === 0 ? (
                <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-3.5 text-center text-xs text-muted">No businesses here</div>
              ) : (
                col.map((b) => {
                  const owner = b.ownerId as unknown as { name?: string } | null;
                  return (
                    <Link
                      key={String(b._id)}
                      href={`/businesses/${b._id}`}
                      className={`flex flex-col gap-2.5 rounded-[14px] border border-line bg-card p-3.5 shadow-sh transition hover:border-v active:translate-y-px ${b.deletedAt ? "opacity-60" : ""}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Initial name={b.name || b.brand} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm leading-tight font-semibold">{b.name || `@${b.brand}`}</span>
                          <span className="text-xs text-muted">@{b.brand}</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-muted">
                        <Icon name="cal" size={13} />
                        {b.nextFollowUpDate ? `Follow-up ${fmtDate(b.nextFollowUpDate)}` : `Updated ${fmtDate(b.updatedAt)}`}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {b.meetingCount > 0 && (
                          <span className={`${pill} bg-vt text-vtx`}>
                            {b.meetingCount} meeting{b.meetingCount > 1 ? "s" : ""}
                          </span>
                        )}
                        {b.deletedAt && <span className={`${pill} bg-badb text-bad`}>Deleted</span>}
                        {isAdmin && <span className="ml-auto text-xs text-muted">{owner?.name ?? "–"}</span>}
                      </span>
                    </Link>
                  );
                })
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
