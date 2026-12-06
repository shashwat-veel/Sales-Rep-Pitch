import { Suspense } from "react";
import { SOURCES } from "@/lib/leads";
import { listLeads } from "@/lib/services";
import { pageActor } from "@/lib/session";
import { addBusiness } from "../actions";
import { card, fmtDate, Icon, Initial, muted, one, page, PageHead, pill, smallButton, smallInput } from "../ui";

export const metadata = { title: "Leads · Prospect report" };

const label = Object.fromEntries(SOURCES.map((x) => [x.id, x.label]));

export default function LeadsPage({ searchParams }: PageProps<"/leads">) {
  return (
    <main className={`${page} grid gap-6`}>
      <PageHead title="Leads" sub="Businesses posting jobs for UGC creators right now. Each one already pays for creator content, so they're worth pitching Veel to." />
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
      <form className="flex flex-wrap items-center gap-2.5">
        <label className="flex min-h-10 flex-[1_1_240px] items-center gap-2 rounded-full border border-line2 bg-card px-3.5 focus-within:border-v focus-within:ring-4 focus-within:ring-ring sm:max-w-[340px]">
          <Icon name="search" size={16} className="text-muted" />
          <span className="sr-only">Search title, company or text</span>
          <input name="q" defaultValue={q} placeholder="Search title or company" className="min-h-[38px] w-full bg-transparent text-[15px] outline-none" />
        </label>
        <label>
          <span className="sr-only">Source</span>
          <select name="source" defaultValue={source} className={`min-h-10 cursor-pointer rounded-full border px-3.5 text-sm font-medium ${source ? "border-v bg-vt text-vtx" : "border-line2 bg-card"}`}>
            <option value="">All sources</option>
            {SOURCES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <button className={smallButton}>Apply</button>
        <span className={`ml-auto text-sm ${muted}`}>
          {leads.length} lead{leads.length === 1 ? "" : "s"}
        </span>
      </form>

      <ul className="flex flex-wrap gap-2" aria-label="Sources">
        {sources.map((r) => (
          <li key={r.source} className={`${pill} ${r.ok ? "bg-vt text-vtx" : "bg-wb text-w"}`} title={r.error || `Checked ${fmtDate(r.fetchedAt)}`}>
            {label[r.source]}: {r.ok ? `${r.count} UGC post${r.count === 1 ? "" : "s"}` : r.error}
          </li>
        ))}
      </ul>

      {leads.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm ${muted}`}>No UGC job posts{q ? " match your search" : " right now"}. Job boards are checked every 6 hours.</div>
      ) : (
        <ol className="grid gap-3 md:grid-cols-2">
          {leads.map((l) => (
            <li key={`${l.source}-${l.id}`} className={`${card} flex flex-col gap-2.5 p-5`}>
              <div className="flex items-start gap-3">
                <Initial name={l.company || l.title} size={40} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] leading-snug font-semibold">{l.title}</h2>
                  <p className={`text-[13px] ${muted}`}>
                    {l.company || "Company not listed"} · {l.postedAt ? fmtDate(l.postedAt) : "date unknown"}
                  </p>
                </div>
                <span className={`${pill} bg-off text-muted`}>{label[l.source]}</span>
              </div>
              {l.snippet && <p className="line-clamp-3 text-sm text-ink2">{l.snippet}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {l.pay && <span className={`${pill} bg-okb text-ok`}>{l.pay}</span>}
                <a href={l.url} target="_blank" rel="noreferrer" className={`${smallButton} ml-auto`}>
                  Open post <Icon name="ext" size={14} />
                </a>
              </div>
              {(l.website || l.socials?.length) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {l.website && (
                    <a href={l.website} target="_blank" rel="noreferrer" className="underline text-vtx hover:opacity-80">
                      Website
                    </a>
                  )}
                  {l.socials?.map((sc) => (
                    <a key={sc.platform} href={sc.url} target="_blank" rel="noreferrer" className="capitalize underline text-vtx hover:opacity-80">
                      {sc.platform}
                    </a>
                  ))}
                </div>
              )}
              <form action={addBusiness} className="flex items-center gap-1.5">
                <input type="hidden" name="name" value={l.company} />
                <input type="hidden" name="website" value={l.website ?? ""} />
                <input
                  name="brand"
                  required
                  defaultValue={l.instagram ?? ""}
                  placeholder="their instagram handle"
                  aria-label={`Instagram handle for ${l.company || l.title}`}
                  className={`${smallInput} flex-1`}
                />
                <button className={smallButton}>Add as business</button>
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
