import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CREATOR_STATUSES, OUTREACH_CHANNELS } from "@/lib/models";
import { formatActionItems, NOTE_REQUIRED, PIPELINE, statusLabel, type ActionItem } from "@/lib/pipeline";
import { HttpError, type Actor } from "@/lib/rbac";
import type { Report } from "@/lib/report";
import { businessDetail, getOutcomes } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { mutate } from "../../actions";
import { ReportView, Section } from "../../report-view";
import { ActivityList, button, dangerButton, dateValue, Flash, fmtDate, fmtTime, input, label, muted, one, Op, smallButton, StatusBadge, Table, textarea } from "../../ui";

export const metadata = { title: "Business · Prospect report" };

const TABS = [
  ["overview", "Overview"],
  ["outcomes", "Outcomes"],
  ["creators", "Creators"],
  ["meetings", "Meetings"],
  ["status", "Status history"],
  ["activity", "Activity"],
] as const;
const CREATOR_LABEL: Record<string, string> = {
  requested: "Requested",
  with_data_team: "With data team",
  added: "Added",
  contacted: "Contacted",
  interested: "Interested",
  confirmed: "Confirmed",
};

type Detail = Awaited<ReturnType<typeof businessDetail>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any; // lean Mongo documents

export default function BusinessPage(props: PageProps<"/businesses/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<p className={muted}>Loading…</p>}>
        <BusinessView {...props} />
      </Suspense>
    </main>
  );
}

async function BusinessView({ params, searchParams }: PageProps<"/businesses/[id]">) {
  const me = await pageActor();
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([t]) => t === one(sp.tab)) ? one(sp.tab) : "overview";
  let d: Detail;
  try {
    d = await businessDetail(me, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const b = d.business as Doc;
  const back = `/businesses/${id}?tab=${tab}`;
  const live = !b.deletedAt;

  return (
    <>
      <Link href="/businesses" className={`text-sm ${muted} hover:underline`}>
        ← Businesses
      </Link>
      <header className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{b.name || `@${b.brand}`}</h1>
        <StatusBadge status={b.status} />
        {!live && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">Deleted {fmtDate(b.deletedAt)}</span>}
      </header>
      <p className={`mt-1 text-sm ${muted}`}>
        @{b.brand} · added by {b.ownerId?.name ?? "–"} on {fmtDate(b.createdAt)} · updated {fmtDate(b.updatedAt)}
      </p>

      <nav className="mt-6 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800" aria-label="Sections">
        {TABS.map(([t, text]) => (
          <Link
            key={t}
            href={`/businesses/${id}?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${t === tab ? "border-zinc-900 dark:border-zinc-100" : `border-transparent ${muted} hover:text-zinc-900 dark:hover:text-zinc-100`}`}
          >
            {text}
          </Link>
        ))}
      </nav>

      <div className="mt-6 grid gap-8">
        <Flash error={sp.error} />
        {tab === "overview" && <Overview d={d} back={back} live={live} />}
        {tab === "outcomes" && <Outcomes me={me} d={d} back={back} live={live} run={one(sp.run)} pv={one(sp.pv)} />}
        {tab === "creators" && <Creators d={d} back={back} live={live} />}
        {tab === "meetings" && <Meetings d={d} back={back} live={live} />}
        {tab === "status" && <StatusHistory d={d} />}
        {tab === "activity" && <Activity d={d} />}
      </div>
    </>
  );
}

function Overview({ d, back, live }: { d: Detail; back: string; live: boolean }) {
  const b = d.business as Doc;
  const id = String(b._id);
  const facts: [string, React.ReactNode][] = [
    ["Instagram", <a key="ig" href={`https://www.instagram.com/${b.brand}/`} target="_blank" rel="noreferrer" className="underline">@{b.brand}</a>],
    ["Website", b.website || "–"],
    ["Niche", b.niche || "–"],
    ["Competitors", b.competitors.length ? b.competitors.map((c: string) => `@${c}`).join(", ") : "–"],
    ["Status", statusLabel(b.status)],
    ["Owner", `${b.ownerId?.name ?? "–"} (${b.ownerId?.email ?? ""})`],
    ["Date added", fmtDate(b.createdAt)],
    ["Last updated", fmtTime(b.updatedAt)],
    ["Meetings", b.meetingCount],
    ["Next follow-up", fmtDate(b.nextFollowUpDate)],
    ["Analysis runs", b.analysisRuns],
  ];
  return (
    <>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className={`text-xs ${muted}`}>{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {b.notes && <p className="whitespace-pre-wrap text-sm">{b.notes}</p>}

      {live && (
        <>
          <Section title="Change status" note={`A reason is required for ${NOTE_REQUIRED.map(statusLabel).join(" and ")}.`}>
            <form action={mutate} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
              <Op op="business.status" back={back} id={id} />
              <label className={label}>
                New status
                <select name="status" defaultValue={b.status} className={input}>
                  {PIPELINE.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Note
                <input name="note" className={input} />
              </label>
              <button className={button}>Save status</button>
            </form>
          </Section>

          <Section title="Business details">
            <form action={mutate} className="grid gap-3 sm:grid-cols-2">
              <Op op="business.update" back={back} id={id} />
              <label className={label}>
                Name
                <input name="name" defaultValue={b.name} className={input} />
              </label>
              <label className={label}>
                Website
                <input name="website" defaultValue={b.website} className={input} />
              </label>
              <label className={label}>
                Niche
                <input name="niche" defaultValue={b.niche} className={input} />
              </label>
              <label className={label}>
                Competitors (up to 3)
                <input name="competitors" defaultValue={b.competitors.join(", ")} className={input} />
              </label>
              <label className={`${label} sm:col-span-2`}>
                Notes
                <textarea name="notes" defaultValue={b.notes} className={textarea} />
              </label>
              <div>
                <button className={button}>Save details</button>
              </div>
            </form>
          </Section>

          <div className="flex flex-wrap gap-3">
            <form action={mutate}>
              <Op op="analysis.run" back={`/businesses/${id}?tab=outcomes`} id={id} />
              <button className={button}>Re-run analysis</button>
            </form>
            <form action={mutate}>
              <Op op="business.delete" back={back} id={id} />
              <button className={dangerButton}>Delete business</button>
            </form>
          </div>
        </>
      )}
    </>
  );
}

async function Outcomes({ me, d, back, live, run, pv }: { me: Actor; d: Detail; back: string; live: boolean; run: string; pv: string }) {
  const b = d.business as Doc;
  const id = String(b._id);
  const o = await getOutcomes(me, id, { run, profileVersion: pv });
  const profile = o.profile?.data as Doc;
  const pick = (kind: string) => o.analysis.find((x) => x.kind === kind)?.data as Doc;
  const report: Report = {
    brand: pick("what_works")?.analysis ?? null,
    competitors: o.analysis.filter((x) => x.kind === "competitor" && (x.data as Doc).analysis).map((x) => (x.data as Doc).analysis),
    failed: pick("report")?.failed ?? [],
    creators: pick("creator_suggestions")?.creators ?? [],
    nicheTags: pick("report")?.nicheTags ?? [],
  };
  const shortlisted = new Set(d.creators.filter((c) => !c.deletedAt).map((c) => c.handle));
  const collabs: Doc[] = pick("what_works")?.pastCollaborations ?? [];
  const generated = o.analysis[0]?.generatedAt;

  return (
    <>
      <Section
        title="Brand profile"
        note={o.profile ? `Version ${o.profile.version} of ${d.profileVersions.length} · saved ${fmtTime(o.profile.generatedAt)}` : "Run an analysis to create it."}
        action={<VersionLinks items={d.profileVersions.map((v) => ({ n: v.version, at: v.generatedAt }))} current={o.profile?.version} href={(n) => `/businesses/${id}?tab=outcomes&pv=${n}${run ? `&run=${run}` : ""}`} />}
      >
        {profile && (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Name", profile.name],
              ["Bio", profile.biography],
              ["Website", profile.website],
              ["Followers", profile.followers?.toLocaleString("en")],
              ["Niche (top hashtags)", profile.niche],
              ["Products", profile.products],
              ["Look and feel", profile.lookAndFeel],
              ["Readiness score", profile.readinessScore == null ? "" : `${profile.readinessScore} / 100`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className={`text-xs ${muted}`}>{k}</dt>
                <dd className="whitespace-pre-wrap text-sm">{v || "–"}</dd>
              </div>
            ))}
          </dl>
        )}
        {live && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">Edit products, look and feel, readiness (saves a new version)</summary>
            <form action={mutate} className="mt-3 grid gap-3 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
              <Op op="brand_profile.save" back={`/businesses/${id}?tab=outcomes`} id={id} />
              <label className={label}>
                Products
                <input name="products" defaultValue={profile?.products ?? ""} className={input} />
              </label>
              <label className={label}>
                Look and feel
                <input name="lookAndFeel" defaultValue={profile?.lookAndFeel ?? ""} className={input} />
              </label>
              <label className={label}>
                Readiness (0–100)
                <input name="readinessScore" type="number" min={0} max={100} defaultValue={profile?.readinessScore ?? ""} className={input} />
              </label>
              <button className={button}>Save</button>
            </form>
          </details>
        )}
      </Section>

      <Section
        title="Analysis"
        note={o.run ? `Run ${o.run} of ${o.latestRun} · generated ${fmtTime(generated)}${o.run !== o.latestRun ? " · an older version" : " · latest"}` : "No analysis saved yet."}
        action={<VersionLinks items={d.runs.map((r) => ({ n: r.run as number, at: r.generatedAt }))} current={o.run} href={(n) => `/businesses/${id}?tab=outcomes&run=${n}${pv ? `&pv=${pv}` : ""}`} />}
      >
        {collabs.length > 0 && (
          <p className="mb-4 text-sm">
            <span className="font-medium">Past creator collaborations (accounts @{b.brand} tags): </span>
            {collabs.map((c) => `@${c.handle}${c.paid ? " (paid tag)" : ""}`).join(", ")}
          </p>
        )}
        {o.run > 0 && <ReportView r={report} brand={b.brand} competitors={b.competitors} businessId={live ? id : undefined} shortlisted={shortlisted} />}
      </Section>

      <Proposals d={d} back={back} live={live} />
    </>
  );
}

function VersionLinks({ items, current, href }: { items: { n: number; at: Date | string }[]; current?: number | null; href: (n: number) => string }) {
  if (items.length < 2) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">View previous versions</summary>
      <ul className="mt-1 grid gap-1">
        {items.map((v) => (
          <li key={v.n}>
            {v.n === current ? (
              <span className="font-medium">
                v{v.n} · {fmtTime(v.at)} (showing)
              </span>
            ) : (
              <Link href={href(v.n)} className="underline">
                v{v.n} · {fmtTime(v.at)}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Proposals({ d, back, live }: { d: Detail; back: string; live: boolean }) {
  const id = String(d.business._id);
  const creators = d.creators.filter((c) => !c.deletedAt);
  const handle = new Map(d.creators.map((c) => [String(c._id), c.handle]));
  return (
    <Section title="Proposals and draft campaigns" note="A draft proposal is the draft campaign. Marking it sent records the date.">
      {d.proposals.length > 0 && (
        <ul className="mb-4 grid gap-2">
          {d.proposals.map((p) => (
            <li key={String(p._id)} className={`rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800 ${p.deletedAt ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.title}</span>
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{p.status === "sent" ? `Sent ${fmtDate(p.sentAt)}` : "Draft"}</span>
                {p.deletedAt && <span className="text-xs text-red-700">deleted</span>}
                <span className={`text-xs ${muted}`}>created {fmtDate(p.createdAt)}</span>
                {live && !p.deletedAt && (
                  <span className="ml-auto flex gap-2">
                    {p.status !== "sent" && (
                      <form action={mutate}>
                        <Op op="proposal.send" back={back} proposalId={String(p._id)} />
                        <button className={smallButton}>Mark sent</button>
                      </form>
                    )}
                    <form action={mutate}>
                      <Op op="proposal.delete" back={back} proposalId={String(p._id)} />
                      <button className={dangerButton}>Delete</button>
                    </form>
                  </span>
                )}
              </div>
              {p.notes && <p className="mt-1 whitespace-pre-wrap">{p.notes}</p>}
              <p className={`mt-1 text-xs ${muted}`}>
                Creators: {p.creatorRequestIds.length ? p.creatorRequestIds.map((c) => `@${handle.get(String(c)) ?? "?"}`).join(", ") : "none"}
              </p>
            </li>
          ))}
        </ul>
      )}
      {live && (
        <form action={mutate} className="grid gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <Op op="proposal.create" back={back} id={id} />
          <label className={label}>
            Title
            <input name="title" required className={input} />
          </label>
          <label className={label}>
            Notes
            <textarea name="notes" className={textarea} />
          </label>
          {creators.length > 0 && (
            <fieldset className="flex flex-wrap gap-3 text-sm">
              <legend className="mb-1 font-medium">Creators from the shortlist</legend>
              {creators.map((c) => (
                <label key={String(c._id)} className="flex items-center gap-1">
                  <input type="checkbox" name="creatorRequestIds" value={String(c._id)} /> @{c.handle}
                </label>
              ))}
            </fieldset>
          )}
          <div>
            <button className={button}>Create draft</button>
          </div>
        </form>
      )}
    </Section>
  );
}

function Creators({ d, back, live }: { d: Detail; back: string; live: boolean }) {
  const b = d.business as Doc;
  const id = String(b._id);
  const outreachBy = Map.groupBy(d.outreach, (o) => String(o.creatorRequestId));
  const pending = d.creators.filter((c) => !c.deletedAt && c.status === "requested").length;
  return (
    <>
      <Section
        title={`Shortlist (${d.creators.filter((c) => !c.deletedAt).length})`}
        note="Add creators from the Outcomes tab. Send the ones at Requested to the data team, then track each one."
        action={
          live &&
          pending > 0 && (
            <form action={mutate}>
              <Op op="creator.submit" back={back} id={id} />
              <button className={button}>Send {pending} to data team</button>
            </form>
          )
        }
      >
        {d.creators.length === 0 ? (
          <p className={`text-sm ${muted}`}>No creators on the shortlist yet.</p>
        ) : (
          <Table head={["Creator", "Status", "Outreach", ""]} minWidth={760}>
            {d.creators.map((c) => {
              const cid = String(c._id);
              return (
                <tr key={cid} className={c.deletedAt ? "opacity-60" : ""}>
                  <td>
                    <a href={`https://www.instagram.com/${c.handle}/`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                      @{c.handle}
                    </a>
                    <div className={`text-xs ${muted}`}>{c.deletedAt ? `removed ${fmtDate(c.deletedAt)}` : `added ${fmtDate(c.createdAt)}`}</div>
                  </td>
                  <td>
                    {live && !c.deletedAt ? (
                      <form action={mutate} className="flex gap-2">
                        <Op op="creator.status" back={back} creatorId={cid} />
                        <select name="status" defaultValue={c.status} className={`${input} h-8 w-44`} aria-label={`Status of @${c.handle}`}>
                          {CREATOR_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {CREATOR_LABEL[s]}
                            </option>
                          ))}
                        </select>
                        <button className={smallButton}>Save</button>
                      </form>
                    ) : (
                      CREATOR_LABEL[c.status]
                    )}
                  </td>
                  <td>
                    <ul className="grid gap-1 text-xs">
                      {(outreachBy.get(cid) ?? []).map((o) => (
                        <li key={String(o._id)} className={o.deletedAt ? "line-through opacity-60" : ""}>
                          {fmtDate(o.createdAt)} · {o.channel.replace("_", " ")}
                          {o.note && `: ${o.note}`}
                          {live && !o.deletedAt && (
                            <form action={mutate} className="ml-2 inline">
                              <Op op="outreach.delete" back={back} outreachId={String(o._id)} />
                              <button className="underline">delete</button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                    {live && !c.deletedAt && (
                      <form action={mutate} className="mt-2 flex flex-wrap gap-2">
                        <Op op="outreach.create" back={back} creatorId={cid} />
                        <select name="channel" className={`${input} h-8 w-32`} aria-label="Channel">
                          {OUTREACH_CHANNELS.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch.replace("_", " ")}
                            </option>
                          ))}
                        </select>
                        <input name="note" placeholder="Note (optional)" className={`${input} h-8 w-48`} />
                        <button className={smallButton}>Log outreach</button>
                      </form>
                    )}
                  </td>
                  <td>
                    {live && !c.deletedAt && (
                      <form action={mutate}>
                        <Op op="creator.remove" back={back} creatorId={cid} />
                        <button className={dangerButton}>Remove</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Section>
      <p className="text-sm">
        <a href={`/api/creators?${new URLSearchParams({ brand: b.brand, competitors: b.competitors.join(",") })}`} className="underline">
          Download creator request list (CSV)
        </a>
      </p>
    </>
  );
}

function MeetingForm({ op, back, ids, m }: { op: string; back: string; ids: Record<string, string>; m?: Doc }) {
  return (
    <form action={mutate} className="grid gap-3 sm:grid-cols-2">
      <Op op={op} back={back} {...ids} />
      <label className={label}>
        Meeting date
        <input type="date" name="meetingDate" required defaultValue={dateValue(m?.meetingDate)} className={input} />
      </label>
      <label className={label}>
        Next follow-up
        <input type="date" name="nextFollowUpDate" defaultValue={dateValue(m?.nextFollowUpDate)} className={input} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Attendees (comma separated)
        <input name="attendees" defaultValue={m?.attendees.join(", ") ?? ""} className={input} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Minutes (markdown)
        <textarea name="summary" defaultValue={m?.summary ?? ""} className={`${textarea} min-h-32 font-mono`} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Decisions
        <textarea name="decisions" defaultValue={m?.decisions ?? ""} className={textarea} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Action items, one per line: <code className="font-normal">[x] Send deck @sam due:2026-12-20</code>
        <textarea name="actionItems" defaultValue={m ? formatActionItems(m.actionItems) : ""} className={`${textarea} font-mono`} />
      </label>
      <div>
        <button className={button}>{m ? "Save changes" : "Add minutes"}</button>
      </div>
    </form>
  );
}

function Meetings({ d, back, live }: { d: Detail; back: string; live: boolean }) {
  const id = String(d.business._id);
  return (
    <>
      {live && (
        <details className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800" open={d.meetings.length === 0}>
          <summary className="cursor-pointer font-medium">Add meeting minutes</summary>
          <div className="mt-3">
            <MeetingForm op="meeting.create" back={back} ids={{ id }} />
          </div>
        </details>
      )}
      {d.meetings.length === 0 && <p className={`text-sm ${muted}`}>No meetings yet.</p>}
      {d.meetings.map((m: Doc) => (
        <article key={String(m._id)} className={`rounded-lg border border-zinc-200 p-4 dark:border-zinc-800 ${m.deletedAt ? "opacity-60" : ""}`}>
          <header className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">Meeting {fmtDate(m.meetingDate)}</h3>
            {m.deletedAt && <span className="text-xs text-red-700">deleted {fmtDate(m.deletedAt)}</span>}
            <span className={`text-xs ${muted}`}>
              by {m.createdBy?.name ?? "–"} · next follow-up {fmtDate(m.nextFollowUpDate)}
            </span>
          </header>
          {m.attendees.length > 0 && <p className="mt-1 text-sm">Attendees: {m.attendees.join(", ")}</p>}
          {m.summary && <p className="mt-2 whitespace-pre-wrap text-sm">{m.summary}</p>}
          {m.decisions && (
            <p className="mt-2 whitespace-pre-wrap text-sm">
              <span className="font-medium">Decisions: </span>
              {m.decisions}
            </p>
          )}
          {m.actionItems.length > 0 && (
            <ul className="mt-2 grid gap-1 text-sm">
              {m.actionItems.map((i: ActionItem, n: number) => (
                <li key={n}>
                  <span aria-label={i.done ? "Done" : "Open"}>{i.done ? "☑" : "☐"}</span> {i.text}
                  {i.assignee && <span className={muted}> · {i.assignee}</span>}
                  {i.dueDate && <span className={muted}> · due {fmtDate(i.dueDate)}</span>}
                </li>
              ))}
            </ul>
          )}
          {m.edits.length > 0 && (
            <details className="mt-2 text-xs">
              <summary className={`cursor-pointer ${muted}`}>Edit history ({m.edits.length})</summary>
              <ul className="mt-1 grid gap-1">
                {m.edits.map((e: Doc, n: number) => (
                  <li key={n}>
                    {fmtTime(e.editedAt)} · {e.editedBy?.name ?? "–"} changed {Object.keys(e.changes ?? {}).join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {live && !m.deletedAt && (
            <div className="mt-3 flex flex-wrap items-start gap-3">
              <details className="grow">
                <summary className="cursor-pointer text-sm font-medium">Edit</summary>
                <div className="mt-3">
                  <MeetingForm op="meeting.update" back={back} ids={{ meetingId: String(m._id) }} m={m} />
                </div>
              </details>
              <form action={mutate}>
                <Op op="meeting.delete" back={back} meetingId={String(m._id)} />
                <button className={dangerButton}>Delete</button>
              </form>
            </div>
          )}
        </article>
      ))}
    </>
  );
}

function StatusHistory({ d }: { d: Detail }) {
  return (
    <ol className="grid gap-2">
      {d.statusHistory.map((h: Doc) => (
        <li key={String(h._id)} className="flex flex-wrap items-center gap-2 text-sm">
          <span className={`tabular-nums ${muted}`}>{fmtTime(h.changedAt)}</span>
          {h.fromStatus ? <StatusBadge status={h.fromStatus} /> : <span className={muted}>Created as</span>}
          {h.fromStatus && "→"}
          <StatusBadge status={h.toStatus} />
          <span className={muted}>by {h.changedBy?.name ?? "–"}</span>
          {h.note && <span>“{h.note}”</span>}
        </li>
      ))}
    </ol>
  );
}

function Activity({ d }: { d: Detail }) {
  return <ActivityList items={d.activity} />;
}
