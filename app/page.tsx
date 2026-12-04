import Form from "next/form";
import Image from "next/image";
import { Suspense } from "react";
import { parseHandles, type Analysis } from "@/lib/analyze";
import { buildReport, type Report } from "@/lib/report";

type SearchParams = PageProps<"/">["searchParams"];

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const pct = (x: number | null) => (x == null ? "–" : `${(x * 100).toFixed(2)}%`);
const lift = (x: number) => `${x.toFixed(1)}×`;
const ig = (h: string) => `https://www.instagram.com/${h}/`;

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">Prospect report</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          What works on Instagram for a business and its competitors, and which creators they tag.
        </p>
      </header>
      <Suspense fallback={<SearchForm />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const [brand] = parseHandles(first(sp.brand));
  const competitors = parseHandles(first(sp.competitors)).filter((h) => h !== brand).slice(0, 3);

  return (
    <>
      <SearchForm brand={brand} competitors={competitors.join(", ")} />
      {brand ? (
        <Suspense key={[brand, ...competitors].join()} fallback={<Skeleton />}>
          <ReportView brand={brand} competitors={competitors} />
        </Suspense>
      ) : (
        <p className="mt-10 text-zinc-500">
          Enter the business&apos;s Instagram handle and up to three competitors. Only business and creator accounts can be read.
        </p>
      )}
    </>
  );
}

function SearchForm({ brand = "", competitors = "" }: { brand?: string; competitors?: string }) {
  const input =
    "h-11 w-full rounded-md border border-zinc-300 bg-white px-3 text-base outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";
  return (
    <Form action="/" className="grid gap-3 rounded-lg border border-zinc-200 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end dark:border-zinc-800">
      <label className="grid gap-1 text-sm font-medium">
        Business handle
        <input name="brand" defaultValue={brand} placeholder="brandname" required className={input} />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Competitors (up to 3)
        <input name="competitors" defaultValue={competitors} placeholder="rival1, rival2, rival3" className={input} />
      </label>
      <button className="h-11 rounded-md bg-zinc-900 px-5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300">
        Analyse
      </button>
    </Form>
  );
}

async function ReportView({ brand, competitors }: { brand: string; competitors: string[] }) {
  const r = await buildReport(brand, competitors);
  const accounts = [r.brand, ...r.competitors].filter((a): a is Analysis => a !== null);
  const csvHref = `/api/creators?${new URLSearchParams({ brand, competitors: competitors.join(",") })}`;

  return (
    <div className="mt-8 grid gap-10">
      {r.failed.length > 0 && (
        <ul className="grid gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          {r.failed.map((f) => (
            <li key={f.handle}>
              <b>@{f.handle}:</b> {f.error}
            </li>
          ))}
        </ul>
      )}

      {accounts.length > 0 && (
        <>
          <Section title="Accounts at a glance">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {accounts.map((a) => (
                <AccountCard key={a.username} a={a} isBrand={a.username === brand} />
              ))}
            </div>
          </Section>

          <Section
            title="Which formats beat each account's average"
            note="Average interactions per post for each format, compared with the account's overall average. Above 1.0× means above normal."
          >
            <FormatMatrix accounts={accounts} brand={brand} />
          </Section>

          <Section title="Posts with above-normal engagement" note="More than 1.5× the account's average likes + comments.">
            <div className="grid gap-6 lg:grid-cols-2">
              {accounts.map((a) => (
                <TopPosts key={a.username} a={a} />
              ))}
            </div>
          </Section>

          <HashtagGap r={r} />
        </>
      )}

      <Section
        title={`Creators they tag (${r.creators.length})`}
        note="Accounts tagged in the business's and competitors' captions. Tags can include other brands, so check before outreach. Not yet checked against Veel."
        action={
          r.creators.length > 0 && (
            <a
              href={csvHref}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Download request list (CSV)
            </a>
          )
        }
      >
        <CreatorTable r={r} brand={brand} />
      </Section>
    </div>
  );
}

function Section({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          {note && <p className="mt-1 max-w-3xl text-sm text-zinc-500">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Avatar({ src, size }: { src?: string; size: number }) {
  return src ? (
    <Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-full bg-zinc-200" />
  ) : (
    <span style={{ width: size, height: size }} className="inline-block shrink-0 rounded-full bg-zinc-200 dark:bg-zinc-800" />
  );
}

function AccountCard({ a, isBrand }: { a: Analysis; isBrand: boolean }) {
  const stats: [string, string][] = [
    ["Followers", compact.format(a.followers)],
    ["Avg interactions", compact.format(Math.round(a.avgInteractions))],
    ["Engagement rate", pct(a.engagementRate)],
    ["Posts / week", a.postsPerWeek == null ? "–" : a.postsPerWeek.toFixed(1)],
  ];
  return (
    <div className={`rounded-lg border p-4 ${isBrand ? "border-emerald-500 ring-1 ring-emerald-500" : "border-zinc-200 dark:border-zinc-800"}`}>
      <div className="flex items-center gap-3">
        <Avatar src={a.avatar} size={44} />
        <div className="min-w-0">
          <a href={ig(a.username)} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:underline">
            @{a.username}
          </a>
          <span className="text-xs text-zinc-500">{isBrand ? "Business" : "Competitor"}</span>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-zinc-500">{k}</dt>
            <dd className="text-lg font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-zinc-500">
        {a.aboveNormal.length} of {a.postsAnalysed} recent posts above normal
      </p>
    </div>
  );
}

function FormatMatrix({ accounts, brand }: { accounts: Analysis[]; brand: string }) {
  const formats = [...new Set(accounts.flatMap((a) => a.formats.map((f) => f.name)))];
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 text-left text-zinc-500 dark:bg-zinc-900">
          <tr>
            <th className="px-3 py-2 font-medium">Format</th>
            {accounts.map((a) => (
              <th key={a.username} className={`px-3 py-2 font-medium ${a.username === brand ? "text-emerald-700 dark:text-emerald-400" : ""}`}>
                @{a.username}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {formats.map((name) => (
            <tr key={name} className="border-t border-zinc-200 dark:border-zinc-800">
              <td className="px-3 py-2 font-medium">{name}</td>
              {accounts.map((a) => {
                const f = a.formats.find((x) => x.name === name);
                const best = f && a.formats.length > 1 && a.formats[0].name === name;
                return (
                  <td key={a.username} className="px-3 py-2 tabular-nums">
                    {f ? (
                      <>
                        <span className={best ? "font-semibold text-emerald-700 dark:text-emerald-400" : f.lift < 1 ? "text-zinc-500" : ""}>
                          {lift(f.lift)}
                        </span>
                        <span className="ml-1 text-xs text-zinc-500">({f.posts} posts)</span>
                      </>
                    ) : (
                      <span className="text-zinc-400">not used</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopPosts({ a }: { a: Analysis }) {
  const posts = a.aboveNormal.slice(0, 5);
  return (
    <div>
      <h3 className="mb-2 font-semibold">@{a.username}</h3>
      {posts.length === 0 ? (
        <p className="text-sm text-zinc-500">No post stands out; engagement is even across recent posts.</p>
      ) : (
        <ol className="grid gap-2">
          {posts.map((p, i) => (
            <li key={p.permalink ?? i} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium dark:bg-zinc-800">{p.format}</span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{lift(p.lift)} average</span>
                <span className="tabular-nums text-zinc-500">{compact.format(p.interactions)} interactions</span>
                {p.paid && <span className="text-xs text-zinc-500">paid tag</span>}
                {p.permalink && (
                  <a href={p.permalink} target="_blank" rel="noreferrer" className="ml-auto text-xs underline">
                    Open post
                  </a>
                )}
              </div>
              {p.caption && <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{p.caption}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function HashtagGap({ r }: { r: Report }) {
  if (!r.brand || r.competitors.length === 0) return null;
  const own = new Set(r.brand.topHashtags.map((t) => t.tag));
  const gap = [...new Set(r.competitors.flatMap((c) => c.topHashtags.map((t) => t.tag)))].filter((t) => !own.has(t));
  if (gap.length === 0) return null;
  return (
    <Section title="Hashtags competitors use that the business doesn't" note="From each account's 15 most-used hashtags.">
      <div className="flex flex-wrap gap-2">
        {gap.map((t) => (
          <span key={t} className="rounded-full border border-zinc-300 px-2.5 py-1 text-sm dark:border-zinc-700">
            #{t}
          </span>
        ))}
      </div>
    </Section>
  );
}

function CreatorTable({ r, brand }: { r: Report; brand: string }) {
  if (r.creators.length === 0) return <p className="text-sm text-zinc-500">No tagged accounts found in recent captions.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-zinc-50 text-left text-zinc-500 dark:bg-zinc-900">
          <tr>
            {["Account", "Tagged by", "Paid tags", "Followers", "Eng. rate", "Shared hashtags"].map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.creators.map((c) => (
            <tr key={c.handle} className="border-t border-zinc-200 align-top dark:border-zinc-800">
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <Avatar src={c.profile?.avatar} size={32} />
                  <div className="min-w-0">
                    <a href={ig(c.handle)} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                      @{c.handle}
                    </a>
                    <div className="truncate text-xs text-zinc-500">{c.profile ? c.profile.name : "Personal, private or not found"}</div>
                  </div>
                </div>
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-1">
                  {c.mentionedBy.map((m) => (
                    <span
                      key={m}
                      className={`rounded px-1.5 py-0.5 text-xs ${
                        m === brand ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-zinc-100 dark:bg-zinc-800"
                      }`}
                    >
                      @{m}
                    </span>
                  ))}
                </div>
              </td>
              <td className="px-3 py-2 tabular-nums">{c.paid || "–"}</td>
              <td className="px-3 py-2 tabular-nums">{c.profile ? compact.format(c.profile.followers) : "–"}</td>
              <td className="px-3 py-2 tabular-nums">{c.profile ? pct(c.profile.engagementRate) : "–"}</td>
              <td className="px-3 py-2 text-xs text-zinc-600 dark:text-zinc-400">
                {c.profile?.sharedHashtags.length ? c.profile.sharedHashtags.slice(0, 5).map((t) => `#${t}`).join(" ") : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-8 grid animate-pulse gap-4" aria-label="Loading report">
      <div className="h-6 w-56 rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-44 rounded-lg bg-zinc-100 dark:bg-zinc-900" />
        ))}
      </div>
      <div className="h-40 rounded-lg bg-zinc-100 dark:bg-zinc-900" />
    </div>
  );
}
