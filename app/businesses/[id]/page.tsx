import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CREATOR_STATUSES, OUTREACH_CHANNELS } from "@/lib/models";
import { formatActionItems, NOTE_REQUIRED, PIPELINE, statusLabel, type ActionItem } from "@/lib/pipeline";
import { fetchAccount } from "@/lib/instagram";
import { HttpError, type Actor } from "@/lib/rbac";
import type { Report } from "@/lib/report";
import { businessDetail, getOutcomes, reportFromOutcomes } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { mutate } from "../../actions";
import { ReportView, Section } from "../../report-view";
import { SubmitButton } from "../../submit-button";
import { ActivityList, button, dangerButton, dateValue, Flash, fmtDate, fmtShort, fmtTime, Icon, Initial, input, Kpi, label, muted, one, Op, page, pill, smallButton, smallInput, StatusBadge, Table, textarea } from "../../ui";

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
    <main className="w-full">
      <Suspense fallback={<p className={`${page} ${muted}`}>Loading…</p>}>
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
      <div className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-[18px] px-4 pb-[22px] sm:px-8">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 pt-[18px] text-[13px] text-muted">
            <Link href="/businesses" className="rounded-md px-1 py-0.5 hover:text-vtx">
              Pipeline
            </Link>
            <span>/</span>
            <span className="text-ink">{b.name || `@${b.brand}`}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-[18px]">
            <Initial name={b.name || b.brand} size={60} />
            <div className="flex min-w-60 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[28px] font-semibold">{b.name || `@${b.brand}`}</h1>
                <StatusBadge status={b.status} />
                {!live && <span className={`${pill} bg-badb text-bad`}>Deleted {fmtDate(b.deletedAt)}</span>}
              </div>
              <p className={`flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] ${muted} [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5`}>
                <span>
                  <Icon name="insta" size={14} />@{b.brand}
                </span>
                {b.website && (
                  <span>
                    <Icon name="globe" size={14} />
                    {b.website}
                  </span>
                )}
                <span>
                  <Icon name="users" size={14} />
                  {b.competitors.length ? `vs ${b.competitors.map((c: string) => `@${c}`).join(", ")}` : "No competitors"}
                </span>
                <span>
                  <Icon name="user" size={14} />
                  Owner: {b.ownerId?.name ?? "–"} · added {fmtDate(b.createdAt)}
                </span>
              </p>
            </div>
            {live && (
              <div className="flex flex-wrap items-center gap-2">
                <form action={mutate}>
                  <Op op="analysis.run" back={`/businesses/${id}?tab=outcomes`} id={id} />
                  <SubmitButton pending="Analysing…" className={smallButton}>
                    <Icon name="refresh" size={16} />
                    Re-run analysis
                  </SubmitButton>
                </form>
                <Link href={`/businesses/${id}?tab=creators`} className={`${button} min-h-9 px-3.5 text-[13px]`}>
                  <Icon name="plus" size={16} />
                  Build proposal
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="sticky top-16 z-20 border-b border-line bg-card/90 backdrop-blur-md">
        <nav className="mx-auto flex w-full max-w-[1240px] gap-[26px] overflow-x-auto px-4 [scrollbar-width:none] sm:px-8" aria-label="Sections">
          {TABS.map(([t, text]) => {
            const n = t === "creators" ? d.creators.length : t === "meetings" ? b.meetingCount : 0;
            return (
              <Link
                key={t}
                href={`/businesses/${id}?tab=${t}`}
                aria-current={t === tab ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-0.5 pt-3.5 pb-3 text-sm font-medium whitespace-nowrap ${t === tab ? "border-v text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {text}
                {n > 0 && <span className="rounded-full bg-vt px-[7px] text-[11px] leading-[18px] font-semibold text-vtx">{n}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className={`${page} grid gap-6`}>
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
  const confirmed = d.creators.filter((c: Doc) => !c.deletedAt && c.status === "confirmed").length;
  return (
    <>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
        <Kpi label="Status" value={statusLabel(b.status)} hint={`updated ${fmtDate(b.updatedAt)}`} />
        <Kpi label="Analysis runs" value={b.analysisRuns} hint={b.analysisRuns ? "every run is saved" : "not run yet"} tone={b.analysisRuns ? "ok" : "w"} />
        <Kpi label="Creators shortlisted" value={d.creators.filter((c: Doc) => !c.deletedAt).length} hint={`${confirmed} confirmed`} tone={confirmed ? "ok" : undefined} />
        <Kpi label="Meetings" value={b.meetingCount} hint={b.nextFollowUpDate ? `next follow-up ${fmtDate(b.nextFollowUpDate)}` : "no follow-up set"} tone={b.nextFollowUpDate ? undefined : "w"} />
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
      <Section title="Details">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className={`text-xs ${muted}`}>{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {b.notes && <p className="mt-4 whitespace-pre-wrap text-sm">{b.notes}</p>}
      </Section>
      <PitchPanel pitch={d.pitch} script={d.pitchScript} id={id} back={back} live={live} latestRun={b.analysisRuns} />
      </div>

      <BrandToolkit kit={d.brandToolkit} id={id} back={back} live={live} hasWebsite={!!b.website} />
      <CompanySignals signals={d.companySignals} id={id} back={back} live={live} />
      <CompetitorIdeas ideas={d.competitorIdeas} current={b.competitors} id={id} back={back} live={live} />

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
  const report: Report = reportFromOutcomes(o.analysis);
  // Instagram's picture links expire, so refresh avatars and post thumbnails from a live (cached) lookup.
  await Promise.all(
    [report.brand, ...report.competitors].map(async (a) => {
      const r = a && (await fetchAccount(a.username));
      if (!a || !r?.ok) return;
      const thumbs = new Map(r.account.posts.map((p) => [p.permalink, p.thumbnail_url ?? p.media_url]));
      a.avatar = r.account.profile_picture_url ?? a.avatar;
      for (const p of a.aboveNormal) p.thumb = thumbs.get(p.permalink) ?? p.thumb;
    }),
  );
  const runPitch = o.analysis.filter((x) => x.kind === "pitch_summary").sort((x, y) => y.version - x.version)[0] ?? null;
  const runScript = o.analysis.filter((x) => x.kind === "pitch_script").sort((x, y) => y.version - x.version)[0] ?? null;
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
          <p className="text-sm">
            <span className="font-medium">Past creator collaborations (accounts @{b.brand} tags): </span>
            {collabs.map((c) => `@${c.handle}${c.paid ? " (paid tag)" : ""}`).join(", ")}
          </p>
        )}
      </Section>
      {o.run > 0 && <PitchPanel pitch={runPitch} script={runScript} id={id} back={back} live={live} latestRun={o.latestRun} run={o.run} />}
      {o.run > 0 && <ReportView r={report} brand={b.brand} competitors={b.competitors} businessId={live ? id : undefined} shortlisted={shortlisted} />}

      {o.run > 0 && <PostThemes pc={d.postClassification} id={id} back={back} live={live} />}

      <Proposals d={d} back={back} live={live} />
    </>
  );
}

/** LLM-tagged themes of the business's above-normal posts (format/theme/product/collab), reusable for Creative DNA later. */
function PostThemes({ pc, id, back, live }: { pc: Doc | null; id: string; back: string; live: boolean }) {
  const data = pc?.data as Doc;
  return (
    <Section
      title="Post themes"
      note={
        data
          ? `What the above-normal posts are about · ${fmtTime(pc.generatedAt)} · ${data.model}`
          : "Tag the above-normal posts by theme, product and collaboration type with AI."
      }
      action={
        live && (
          <form action={mutate}>
            <Op op="posts.classify" back={back} id={id} />
            <SubmitButton pending="Classifying…" className={smallButton}>
              {data ? "Re-classify" : "Classify posts"}
            </SubmitButton>
          </form>
        )
      }
    >
      {!data ? (
        <p className={`text-sm ${muted}`}>Not classified yet.</p>
      ) : (
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-1.5">
            {(data.themes ?? []).map((t: { theme: string; count: number }) => (
              <span key={t.theme} className={`${pill} bg-vt text-vtx`}>
                {t.theme} · {t.count}
              </span>
            ))}
          </div>
          <Table head={["Format", "Theme", "Product", "Collab", "vs avg", ""]} minWidth={640}>
            {(data.items ?? []).map((p: Doc, i: number) => (
              <tr key={p.permalink ?? i}>
                <td>{p.format}</td>
                <td className="font-medium">{p.theme || "–"}</td>
                <td>{p.product || "–"}</td>
                <td>{p.collab && p.collab !== "none" ? <span className={`${pill} bg-okb text-ok`}>{p.collab}</span> : "–"}</td>
                <td className="tabular-nums">{p.lift ? `${p.lift.toFixed(1)}×` : "–"}</td>
                <td>
                  {p.permalink && (
                    <a href={p.permalink} target="_blank" rel="noreferrer" className="text-xs underline">
                      Open
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </Section>
  );
}

/** Claude proposes competitors from the niche; the rep ticks up to 3 and saves them. Nothing changes until they save. */
async function CompetitorIdeas({ ideas, current, id, back, live }: { ideas: Doc | null; current: string[]; id: string; back: string; live: boolean }) {
  const list: Doc[] = ideas?.data?.ideas ?? [];
  const fresh = list.filter((i) => !current.includes(i.handle));
  // Profile pictures, looked up live (cached for hours) because Instagram's picture links expire.
  const logo = new Map(
    await Promise.all(
      [...current, ...fresh.filter((i) => i.found).map((i) => i.handle as string)].map(async (h) => {
        const r = await fetchAccount(h);
        return [h, r.ok ? r.account.profile_picture_url : undefined] as const;
      }),
    ),
  );
  const suggest = live && (
    <form action={mutate}>
      <Op op="competitors.suggest" back={back} id={id} />
      <SubmitButton pending="Finding competitors…" className={smallButton}>
        <Icon name="spark" size={16} />
        {ideas ? "Suggest again" : "Suggest competitors"}
      </SubmitButton>
    </form>
  );
  return (
    <Section
      title="Competitors"
      note={
        ideas
          ? `Suggested by ${ideas.data.model} · ${fmtTime(ideas.generatedAt)} · ${ideas.generatedBy?.name ?? "–"}. Each one was checked on Instagram. Pick up to 3, then save.`
          : "AI proposes competitors from the niche, brand toolkit and Instagram bio, and checks each one exists on Instagram. You pick which to use."
      }
      action={suggest}
    >
      <form action={mutate} className="grid gap-4">
        <Op op="business.update" back={back} id={id} />
        {/* Unticking everything clears the list. */}
        <input type="hidden" name="competitors" value="" />
        <div className="grid gap-2.5 sm:grid-cols-2">
          {current.map((h) => (
            <IdeaRow key={h} handle={h} logo={logo.get(h)} checked live={live} note="Current competitor" />
          ))}
          {fresh.map((i) => (
            <IdeaRow
              key={i.handle}
              handle={i.handle}
              logo={logo.get(i.handle)}
              live={live && i.found}
              name={i.name}
              note={i.found ? `${i.followers == null ? "" : `${Number(i.followers).toLocaleString("en")} followers · `}${i.reason}` : `Not found on Instagram: ${i.error}`}
              missing={!i.found}
            />
          ))}
        </div>
        {current.length === 0 && fresh.length === 0 && (
          <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-4 text-center text-[13px] text-muted">No competitors yet. Suggest some, or add them under Business details.</div>
        )}
        {live && (current.length > 0 || fresh.some((i) => i.found)) && (
          <div className="flex flex-wrap items-center gap-3">
            <button className={`${button} min-h-9 px-3.5 text-[13px]`}>Save competitors</button>
            <span className={`text-xs ${muted}`}>Up to 3 are kept. Re-run the analysis afterwards to compare them.</span>
          </div>
        )}
      </form>
    </Section>
  );
}

function IdeaRow({ handle, name, logo, note, checked, live, missing }: { handle: string; name?: string; logo?: string; note: string; checked?: boolean; live: boolean; missing?: boolean }) {
  return (
    <label
      className={`flex items-center gap-3 rounded-[14px] border p-3.5 transition-colors has-checked:border-v has-checked:bg-vt ${missing ? "border-dashed border-line2 opacity-70" : "border-line"} ${live ? "cursor-pointer hover:border-line2" : ""}`}
    >
      <Initial name={name || handle} src={logo} size={40} round />
      <span className="min-w-0 flex-1 text-sm">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">@{handle}</span>
          {name && <span className={`truncate text-xs ${muted}`}>{name}</span>}
        </span>
        <span className={`block text-xs ${missing ? "text-w" : muted}`}>{note}</span>
      </span>
      <a
        href={`https://www.instagram.com/${handle}/`}
        target="_blank"
        rel="noreferrer"
        title="Open on Instagram"
        aria-label={`Open @${handle} on Instagram`}
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunk hover:text-vtx"
      >
        <Icon name="ext" size={15} />
      </a>
      <input type="checkbox" name="competitors" value={handle} defaultChecked={checked} disabled={!live} aria-label={`Use @${handle}`} className="size-[18px] shrink-0 cursor-pointer rounded accent-v disabled:cursor-default" />
    </label>
  );
}

/** Niche, products, audience, tone and colours pulled from the business website. */
/** Recent funding / launches / news about the business, from grounded web search — the intel reps gather by hand. */
function CompanySignals({ signals, id, back, live }: { signals: Doc | null; id: string; back: string; live: boolean }) {
  const s = signals?.data as Doc;
  return (
    <Section
      title="Company signals"
      note={s ? `Recent funding, launches and news · ${fmtTime(signals.generatedAt)} · ${s.model}` : "Pull recent funding, launches and news about this business from the web."}
      action={
        live && (
          <form action={mutate}>
            <Op op="signals.fetch" back={back} id={id} />
            <SubmitButton pending="Searching…" className={smallButton}>
              {s ? "Refresh signals" : "Pull signals"}
            </SubmitButton>
          </form>
        )
      }
    >
      {!s ? (
        <p className={`text-sm ${muted}`}>Not pulled yet.</p>
      ) : (
        <div className="grid gap-3">
          <p className="whitespace-pre-wrap text-sm">{s.summary}</p>
          {(s.sources ?? []).length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {s.sources.map((src: { title: string; url: string }, i: number) => (
                <a key={src.url} href={src.url} target="_blank" rel="noreferrer" className="underline text-muted hover:text-vtx">
                  {i + 1}. {src.title.slice(0, 50) || src.url}
                </a>
              ))}
            </div>
          )}
          <p className={`text-xs ${muted}`}>From web search — verify anything you quote in a pitch.</p>
        </div>
      )}
    </Section>
  );
}

function BrandToolkit({ kit, id, back, live, hasWebsite }: { kit: Doc | null; id: string; back: string; live: boolean; hasWebsite: boolean }) {
  const k = kit?.data as Doc;
  const extract = live && hasWebsite && (
    <form action={mutate}>
      <Op op="brandkit.extract" back={back} id={id} />
      <SubmitButton pending="Reading site…" className={smallButton}>
        <Icon name="spark" size={16} />
        {k ? "Re-extract from website" : "Extract from website"}
      </SubmitButton>
    </form>
  );
  return (
    <Section
      title="Brand toolkit"
      note={k ? `From ${k.sourceUrl} · ${fmtTime(kit.generatedAt)} · by ${kit.generatedBy?.name ?? "–"}` : hasWebsite ? "Pull the niche, products and brand colours from the website with AI." : "Add the website (Business details) to extract the toolkit."}
      action={extract}
    >
      {!k ? (
        <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-4 text-center text-[13px] text-muted">Not extracted yet.</div>
      ) : (
        <div className="grid gap-5">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {([
              ["Niche", k.niche],
              ["Products", k.products],
              ["Audience", k.audience],
              ["Tone", k.tone],
            ] as [string, string][])
              .filter(([, v]) => v)
              .map(([label, v]) => (
                <div key={label}>
                  <dt className={`text-xs ${muted}`}>{label}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
          </dl>
          {k.keywords?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {k.keywords.map((w: string) => (
                <span key={w} className={`${pill} bg-vt text-vtx`}>
                  {w}
                </span>
              ))}
            </div>
          )}
          {k.colors?.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {k.colors.map((c: { hex: string; role: string }) => (
                <div key={c.hex + c.role} className="flex items-center gap-2">
                  <span className="size-8 rounded-lg border border-line2" style={{ backgroundColor: c.hex }} />
                  <div className="text-xs">
                    <div className="font-medium tabular-nums">{c.hex}</div>
                    <div className={muted}>{c.role}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {k.fonts?.length > 0 && (
            <p className="text-sm">
              <span className={muted}>Fonts: </span>
              {k.fonts.join(", ")}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

/** Claude's talking points for a run, with a button to write (or rewrite) them. Without `run`, uses the latest run. */
function PitchPanel({ pitch, script, id, back, live, latestRun, run }: { pitch: Doc | null; script?: Doc | null; id: string; back: string; live: boolean; latestRun: number; run?: number }) {
  const p = pitch?.data as Doc;
  const sc = script?.data as Doc;
  return (
    <aside className="flex flex-col gap-3.5 rounded-[20px] border border-white/6 bg-talk p-6 text-white shadow-sh">
      <div>
        <h2 className="text-lg font-semibold">Your talking points</h2>
        <p className="mt-1 text-sm text-talktx">
          {p
            ? `v${pitch.version} for run ${pitch.run}${!run && pitch.run < latestRun ? " (there's a newer run)" : ""} · ${fmtTime(pitch.generatedAt)} · ${pitch.generatedBy?.name ?? "–"}`
            : latestRun
              ? "Claude writes these from the saved analysis. Check every point before the call."
              : "Run an analysis first."}
        </p>
      </div>
      {p && (
        <>
          <p className="text-[15px]">{p.summary}</p>
          <ol className="grid gap-2.5">
            {p.talkingPoints.map((t: string, i: number) => (
              <li key={i} className="flex gap-3 rounded-[14px] bg-white/7 p-3.5 text-sm leading-normal">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-v text-xs font-semibold">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          {p.gap && (
            <p className="text-sm">
              <span className="font-semibold">Gap to pitch: </span>
              {p.gap}
            </p>
          )}
          {p.creatorAngle && (
            <p className="text-sm">
              <span className="font-semibold">Creator angle: </span>
              {p.creatorAngle}
            </p>
          )}
          <p className="text-xs text-talktx">Written by {p.model} from public likes and comments only. It can be wrong; check the numbers on the Outcomes tab.</p>
        </>
      )}
      {live && latestRun > 0 && (
        <form action={mutate}>
          <Op op="pitch.write" back={back} id={id} run={run ? String(run) : ""} />
          <SubmitButton pending="Writing…" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-medium text-[#040231] hover:bg-[#EEEBFF] disabled:opacity-70">
            <Icon name="spark" />
            {p ? "Rewrite talking points" : "Write talking points"}
          </SubmitButton>
        </form>
      )}
      {live && latestRun > 0 && (
        <details className="border-t border-white/10 pt-3" open={!!sc}>
          <summary className="cursor-pointer text-sm font-medium">Have your own pitch script? Weave the findings in</summary>
          <form action={mutate} className="mt-2.5 grid gap-2">
            <Op op="pitch.enhance_script" back={back} id={id} run={run ? String(run) : ""} />
            <textarea
              name="script"
              required
              rows={5}
              defaultValue={sc?.repScript ?? ""}
              placeholder="Paste your existing sales pitch script…"
              className="min-h-28 w-full rounded-[14px] bg-white/10 p-3 text-sm text-white placeholder:text-talktx outline-none focus:ring-2 focus:ring-white/30"
            />
            <SubmitButton pending="Incorporating…" className="inline-flex min-h-10 items-center gap-2 justify-self-start rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/25">
              <Icon name="spark" size={16} />
              {sc ? "Redo with findings" : "Incorporate the findings"}
            </SubmitButton>
          </form>
          {sc?.script && (
            <div className="mt-3">
              <p className="mb-1 text-xs text-talktx">Your script with the findings woven in · {sc.model} · v{script?.version}</p>
              <p className="whitespace-pre-wrap rounded-[14px] bg-white/7 p-3.5 text-sm leading-normal">{sc.script}</p>
            </div>
          )}
        </details>
      )}
    </aside>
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
            <li key={String(p._id)} className={`rounded-2xl border border-line bg-card p-3 text-sm ${p.deletedAt ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.title}</span>
                <span className={`${pill} ${p.status === "sent" ? "bg-okb text-ok" : "bg-vt text-vtx"}`}>{p.status === "sent" ? `Sent ${fmtDate(p.sentAt)}` : "Draft"}</span>
                {p.deletedAt && <span className="text-xs text-bad">deleted</span>}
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
              {live && !p.deletedAt ? (
                <div className="mt-2 grid gap-2">
                  <form action={mutate} className="grid gap-1.5">
                    <Op op="proposal.update" back={back} proposalId={String(p._id)} />
                    <textarea
                      name="notes"
                      defaultValue={p.notes}
                      rows={p.notes ? 8 : 3}
                      placeholder="Write or paste your own script, or draft one with AI…"
                      className={textarea}
                    />
                    <button className={`${smallButton} justify-self-start`}>Save script</button>
                  </form>
                  <form action={mutate}>
                    <Op op="proposal.draft_script" back={back} proposalId={String(p._id)} />
                    <SubmitButton pending="Drafting…" className={smallButton}>
                      <Icon name="spark" size={16} />
                      {p.notes ? "Re-draft with AI" : "Draft script with AI"}
                    </SubmitButton>
                  </form>
                </div>
              ) : (
                p.notes && <p className="mt-1 whitespace-pre-wrap">{p.notes}</p>
              )}
              <p className={`mt-1 text-xs ${muted}`}>
                Creators: {p.creatorRequestIds.length ? p.creatorRequestIds.map((c) => `@${handle.get(String(c)) ?? "?"}`).join(", ") : "none"}
              </p>
            </li>
          ))}
        </ul>
      )}
      {live && (
        <form action={mutate} className="grid gap-3 rounded-[20px] border border-line bg-card p-5 shadow-sh">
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

function RecommendedCreators({ d, back, live, id, shortlisted }: { d: Detail; back: string; live: boolean; id: string; shortlisted: Set<string> }) {
  const rec = d.recommendations;
  const items = rec.items as Doc[];
  return (
    <Section
      title={`Recommended creators from Veel${items.length ? ` (${items.length})` : ""}`}
      note={
        rec.keywords.length
          ? `Matched to this niche — ${rec.keywords.slice(0, 8).join(", ")} — against Veel's creator pool by their most-used hashtags.${rec.enriched ? " Engagement is live from Instagram." : ""}`
          : "Extract the brand toolkit on the Overview tab to set a niche, then matching creators from Veel appear here."
      }
      action={
        live &&
        rec.keywords.length > 0 && (
          <form action={mutate}>
            <Op op="creators.recommend" back={back} id={id} />
            <SubmitButton pending="Checking Instagram…" className={smallButton}>
              {rec.enriched ? "Refresh live engagement" : "Add live engagement"}
            </SubmitButton>
          </form>
        )
      }
    >
      {items.length === 0 ? (
        <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-4 text-center text-[13px] text-muted">
          {rec.keywords.length ? "No creators in the Veel pool match this niche yet." : "No niche set yet."}
        </div>
      ) : (
        <Table head={["Creator", "Followers", "Engagement", "Veel collabs", "Matched hashtags", ""]} minWidth={760}>
          {items.map((c) => {
            const on = shortlisted.has(c.handle);
            return (
              <tr key={c.handle}>
                <td>
                  <span className="flex items-center gap-2.5">
                    <Initial name={c.fullName || c.handle} size={34} />
                    <span>
                      <a href={`https://www.instagram.com/${c.handle}/`} target="_blank" rel="noreferrer" className="block font-semibold hover:text-vtx">
                        @{c.handle}
                      </a>
                      <span className={`text-xs ${muted}`}>{c.fullName || ""}</span>
                    </span>
                  </span>
                </td>
                <td className="tabular-nums">{(c.igFollowers ?? c.followers) ? Number(c.igFollowers ?? c.followers).toLocaleString() : "–"}</td>
                <td className="tabular-nums">{c.engagementRate != null ? `${(c.engagementRate * 100).toFixed(2)}%` : "–"}</td>
                <td className="tabular-nums">{c.collabCount ? <span className={`${pill} bg-okb text-ok`}>{c.collabCount}×</span> : "–"}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    {(c.matched ?? []).slice(0, 6).map((h: string) => (
                      <span key={h} className={`${pill} bg-vt text-vtx`}>
                        #{h}
                      </span>
                    ))}
                  </span>
                </td>
                <td>
                  {live &&
                    (on ? (
                      <span className={`${pill} bg-okb text-ok`}>
                        <Icon name="check" size={13} />
                        On shortlist
                      </span>
                    ) : (
                      <form action={mutate}>
                        <Op op="creator.add" back={back} id={id} />
                        <input type="hidden" name="handle" value={c.handle} />
                        <button className={smallButton}>
                          <Icon name="plus" size={15} />
                          Add
                        </button>
                      </form>
                    ))}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </Section>
  );
}

function Creators({ d, back, live }: { d: Detail; back: string; live: boolean }) {
  const b = d.business as Doc;
  const id = String(b._id);
  const outreachBy = Map.groupBy(d.outreach, (o) => String(o.creatorRequestId));
  const pending = d.creators.filter((c) => !c.deletedAt && c.status === "requested").length;
  const shortlisted = new Set(d.creators.filter((c) => !c.deletedAt).map((c) => c.handle));
  return (
    <>
      <RecommendedCreators d={d} back={back} live={live} id={id} shortlisted={shortlisted} />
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
                        <select name="status" defaultValue={c.status} className={`${smallInput} w-44`} aria-label={`Status of @${c.handle}`}>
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
                        <select name="channel" className={`${smallInput} w-32`} aria-label="Channel">
                          {OUTREACH_CHANNELS.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch.replace("_", " ")}
                            </option>
                          ))}
                        </select>
                        <input name="note" placeholder="Note (optional)" className={`${smallInput} w-48`} />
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
        Recording / minutes link (e.g. Fathom)
        <input name="recordingLink" type="url" defaultValue={m?.recordingLink ?? ""} placeholder="https://fathom.video/…" className={input} />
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
        <details className="rounded-[20px] border border-line bg-card p-5 shadow-sh" open={d.meetings.length === 0}>
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-vtx">
            <Icon name="plus" size={16} />
            Add meeting minutes
          </summary>
          <div className="mt-3">
            <MeetingForm op="meeting.create" back={back} ids={{ id }} />
          </div>
        </details>
      )}
      {d.meetings.length === 0 && (
        <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-6 text-center text-[13px] text-muted">No meetings yet. Add minutes after each call.</div>
      )}
      {d.meetings.map((m: Doc) => (
        <article key={String(m._id)} className={`rounded-[20px] border border-line bg-card p-6 shadow-sh ${m.deletedAt ? "opacity-60" : ""}`}>
          <header className="flex flex-wrap items-center gap-3.5">
            <DateBlock d={m.meetingDate} />
            <div className="min-w-56 flex-1">
              <h3 className="text-[15px] font-semibold">Meeting on {fmtDate(m.meetingDate)}</h3>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-muted">
                <span>Minutes by {m.createdBy?.name ?? "–"}</span>
                {m.attendees.length > 0 && <span>With {m.attendees.join(", ")}</span>}
              </p>
            </div>
            {m.deletedAt ? (
              <span className={`${pill} bg-badb text-bad`}>Deleted {fmtDate(m.deletedAt)}</span>
            ) : m.nextFollowUpDate ? (
              <span className={`${pill} bg-vt text-vtx`}>
                <Icon name="cal" size={13} />
                Follow-up {fmtDate(m.nextFollowUpDate)}
              </span>
            ) : (
              <span className={`${pill} bg-off text-muted`}>No follow-up set</span>
            )}
          </header>
          {m.summary && <p className="mt-4 whitespace-pre-wrap text-[15px] text-ink2">{m.summary}</p>}
          {m.decisions && (
            <p className="mt-2 whitespace-pre-wrap text-sm">
              <span className="font-semibold">Decisions: </span>
              {m.decisions}
            </p>
          )}
          {m.actionItems.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-medium text-muted">Action items</p>
              <ul className="grid gap-1.5 text-sm">
                {m.actionItems.map((i: ActionItem, n: number) => (
                  <li key={n} className="flex items-start gap-2.5">
                    <span
                      aria-label={i.done ? "Done" : "Open"}
                      className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[5px] border ${i.done ? "border-v bg-v text-white" : "border-line2"}`}
                    >
                      {i.done && <Icon name="check" size={11} />}
                    </span>
                    <span className={i.done ? "text-muted line-through" : ""}>
                      {i.text}
                      {i.assignee && <span className="text-muted no-underline"> · {i.assignee}</span>}
                      {i.dueDate && <span className="text-muted"> · due {fmtDate(i.dueDate)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {m.recordingLink && (
            <p className="mt-2 text-sm">
              <a href={m.recordingLink} target="_blank" rel="noreferrer" className="underline hover:text-vtx">
                Recording / minutes ↗
              </a>
            </p>
          )}
          {(m.recapEmail || (live && !m.deletedAt)) && (
            <div className="mt-4 rounded-[14px] bg-sunk p-3.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Recap email</span>
                {live && !m.deletedAt && (
                  <form action={mutate} className="ml-auto">
                    <Op op="meeting.draft_email" back={back} meetingId={String(m._id)} />
                    <SubmitButton pending="Drafting…" className={smallButton}>
                      {m.recapEmail ? "Re-draft" : "Draft recap email"}
                    </SubmitButton>
                  </form>
                )}
              </div>
              {m.recapEmail && <p className="mt-2 whitespace-pre-wrap text-sm">{m.recapEmail}</p>}
            </div>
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
            <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-line pt-3.5">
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
    <Section title="Status history" note="Every stage change, newest first.">
      <ol className="grid">
        {d.statusHistory.map((h: Doc) => (
          <li key={String(h._id)} className="flex items-start gap-3 border-t border-line py-3.5 first:border-t-0 first:pt-0 last:pb-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-sunk text-ink2">
              <Icon name={h.fromStatus ? "arrow" : "plus"} size={15} />
            </span>
            <div className="min-w-0 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                {h.fromStatus ? (
                  <>
                    <StatusBadge status={h.fromStatus} />
                    <Icon name="arrow" size={14} className="text-muted" />
                  </>
                ) : (
                  <span>Created as</span>
                )}
                <StatusBadge status={h.toStatus} />
              </p>
              {h.note && <p className="mt-2 rounded-xl bg-sunk px-3 py-2 whitespace-pre-wrap">{h.note}</p>}
              <p className="mt-1 text-xs text-muted">
                {h.changedBy?.name ?? "–"} · {fmtShort(h.changedAt)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** V3 meeting date block: month over day. */
function DateBlock({ d }: { d: Date | string }) {
  const dt = new Date(d);
  const past = dt.getTime() < Date.parse(new Date().toISOString().slice(0, 10));
  return (
    <span className={`w-14 shrink-0 rounded-[14px] py-1.5 text-center ${past ? "bg-sunk text-muted" : "bg-vt text-vtx"}`}>
      <small className="block text-[11px] font-semibold tracking-wide uppercase">{dt.toLocaleString("en", { month: "short", timeZone: "UTC" })}</small>
      <b className="block text-[19px] leading-tight font-bold">{dt.getUTCDate()}</b>
    </span>
  );
}

function Activity({ d }: { d: Detail }) {
  return (
    <Section title="Activity" note="Everything that happened with this business, newest first.">
      <ActivityList items={d.activity} />
    </Section>
  );
}
