import { Suspense } from "react";
import { SOURCES } from "@/lib/leads";
import { listLeads } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { FilterForm } from "../filter-form";
import { card, pillOn, pillSelect, fmtDate, Icon, Initial, label as fieldLabel, muted, one, page, PageHead, pill, smallButton, smallInput } from "../ui";

export const metadata = { title: "UGC leads · Prospect report" };

const label = Object.fromEntries(SOURCES.map((x) => [x.id, x.label]));
const longDate = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function LeadsPage({ searchParams }: PageProps<"/leads">) {
  return (
    <main className={`${page} grid gap-6`}>
      <PageHead title="UGC leads" sub="Discover businesses hiring for UGC and creator-related roles across job platforms." />
      <Suspense fallback={<p className={muted}>Checking job boards…</p>}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/leads">["searchParams"] }) {
  const me = await pageActor();
  const sp = await searchParams;
  const q = one(sp.q);
  const source = one(sp.source);
  const { leads, sources } = await listLeads(me, { q, source });

  return (
    <>
      <FilterForm action="/leads" className="flex flex-wrap items-center gap-2.5">
        <label className="flex min-h-10 flex-[1_1_240px] items-center gap-2 rounded-full border border-line2 bg-card px-3.5 focus-within:border-v focus-within:ring-4 focus-within:ring-ring sm:max-w-[340px]">
          <Icon name="search" size={16} className="text-muted" />
          <span className="sr-only">Search by company or job title</span>
          <input name="q" defaultValue={q} placeholder="Search by company or job title" className="min-h-[38px] w-full bg-transparent text-[15px] outline-none" />
        </label>
        <label>
          <span className="sr-only">Job board</span>
          <select name="source" defaultValue={source} className={`${pillSelect} ${source ? pillOn : ""}`}>
            <option value="">All job boards</option>
            {SOURCES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <span className={`ml-auto text-sm ${muted}`}>
          {leads.length} job post{leads.length === 1 ? "" : "s"}
        </span>
      </FilterForm>

      <ul className="flex flex-wrap gap-2" aria-label="Job boards">
        {sources.map((r) => (
          <li key={r.source} className={`${pill} ${r.ok ? "bg-vt text-vtx" : "bg-wb text-w"}`} title={r.error || `Checked ${fmtDate(r.fetchedAt)}`}>
            {label[r.source]} · {r.ok ? r.count : r.error}
          </li>
        ))}
      </ul>

      {leads.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm ${muted}`}>No UGC job posts{q ? " match your search" : " right now"}. Job boards are checked every 6 hours.</div>
      ) : (
        <ol className="grid gap-3 md:grid-cols-2">
          {leads.map((l) => (
            <li key={`${l.source}-${l.id}`} className={`${card} flex flex-col gap-3.5 p-6`}>
              <div className="flex items-start gap-3">
                <Initial name={l.company || l.title} size={44} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base leading-snug font-semibold">{l.title}</h2>
                  <p className={`text-[13px] ${muted}`}>
                    {l.company || "Company not listed"} · {l.postedAt ? longDate(l.postedAt) : "Date unknown"}
                  </p>
                </div>
                <span className={`${pill} bg-off text-muted`}>{label[l.source]}</span>
              </div>
              {l.snippet && <p className="line-clamp-2 min-h-[2lh] text-[15px] leading-relaxed text-ink">{l.snippet}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {l.pay && <span className={`${pill} bg-okb text-ok`}>{l.pay}</span>}
                <a href={l.url} target="_blank" rel="noreferrer" className={`${smallButton} ml-auto`}>
                  View job post <Icon name="ext" size={14} />
                </a>
              </div>
              {(l.website || l.socials?.length) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  {l.website && (
                    <a href={l.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-vtx underline underline-offset-2 hover:opacity-80">
                      Visit website <Icon name="ext" size={13} />
                    </a>
                  )}
                  {l.socials?.map((sc) => (
                    <a key={sc.platform} href={sc.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 capitalize text-vtx underline underline-offset-2 hover:opacity-80">
                      {sc.platform}
                    </a>
                  ))}
                </div>
              )}
              <form action={addBusiness} className="grid gap-1.5">
                <input type="hidden" name="name" value={l.company} />
                <input type="hidden" name="website" value={l.website ?? ""} />
                <label htmlFor={`ig-${l.source}-${l.id}`} className={fieldLabel}>
                  Business Instagram
                </label>
                <span className="flex items-center gap-2">
                  <input
                    id={`ig-${l.source}-${l.id}`}
                    name="brand"
                    required
                    defaultValue={l.instagram ?? ""}
                    placeholder="@business or profile link"
                    className={`${smallInput} flex-1`}
                  />
                  <button className={smallButton}>Add as business</button>
                </span>
              </form>
            </li>
          ))}
        </ol>
      )}

      <p className={`text-xs ${muted}`}>
        Jobs from{" "}
        {SOURCES.map((x, i) => (
          <span key={x.id}>
            {i > 0 && (i === SOURCES.length - 1 ? " and " : ", ")}
            <a href={x.home} target="_blank" className="font-medium text-vtx hover:underline">
              {x.label}
            </a>
          </span>
        ))}
        , through their public APIs. Only posts that mention UGC or user-generated content are shown. Find the business on Instagram before adding it to
        the pipeline.
      </p>
    </>
  );
}
