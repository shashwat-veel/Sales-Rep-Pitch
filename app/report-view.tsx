import type { Analysis } from "@/lib/analyze";
import { engagementBenchmark } from "@/lib/benchmark";
import type { Report } from "@/lib/report";
import { mutate } from "./actions";
import { Icon } from "./ui";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const pct = (x: number | null) => (x == null ? "–" : `${(x * 100).toFixed(2)}%`);
const lift = (x: number) => `${x.toFixed(1)}×`;
const ig = (h: string) => `https://www.instagram.com/${h}/`;
// Deep link into Meta's public Ad Library (no login, no EU limit) for an advertiser, searched by name/handle across all countries.
const adLibrary = (q: string) =>
  `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&media_type=all&search_type=keyword_unordered&q=${encodeURIComponent(q)}`;

/** The saved analysis of one run. With `businessId`, each tagged creator gets an "Add to shortlist" button. */
export function ReportView({ r, brand, competitors, businessId, shortlisted }: { r: Report; brand: string; competitors: string[]; businessId?: string; shortlisted?: Set<string> }) {
  const accounts = [r.brand, ...r.competitors].filter((a): a is Analysis => a !== null);
  const csvHref = `/api/creators?${new URLSearchParams({ brand, competitors: competitors.join(",") })}`;

  return (
    <div className="grid gap-6">
      {r.failed.length > 0 && (
        <ul className="grid gap-1 rounded-[14px] border border-w/35 bg-wb px-3.5 py-3 text-[13px] text-ink">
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
            <div className="grid gap-8">
              {accounts.map((a) => (
                <TopPosts key={a.username} a={a} />
              ))}
            </div>
          </Section>

          <PaidPartnerships accounts={accounts} />

          <HashtagGap r={r} />

          <Section
            title="Ads compared"
            note="From Meta's Ad Library, ads shown in the EU only (Meta doesn't publish other ads that aren't political). Ads an advertiser keeps running for a long time are usually ones worth paying for. Matched by Facebook Page name, so check the page names."
          >
            <AdsCompare r={r} brand={brand} />
          </Section>
        </>
      )}

      <Section
        title={`Creators they tag (${r.creators.length})`}
        note="Accounts found in the business's and competitors' captions, ordered by those who tag the business back and by engagement first. 'Tagged them' means the creator mentions the business/competitors in their own posts. Tags can include other brands, so check before outreach. Not yet checked against Veel."
        action={
          r.creators.length > 0 && (
            <a
              href={csvHref}
              className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-line2 bg-card px-3.5 text-[13px] font-medium hover:border-v hover:text-vtx"
            >
              Download request list (CSV)
            </a>
          )
        }
      >
        <CreatorTable r={r} brand={brand} businessId={businessId} shortlisted={shortlisted} />
      </Section>
    </div>
  );
}

export function Section({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    // Tables inside a section card keep their border but drop their own shadow.
    <section className="rounded-[20px] border border-line bg-card p-6 shadow-sh [&_[data-table]]:shadow-none">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {note && <p className="mt-1 max-w-3xl text-sm text-muted">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Profile photo over the account's initial. Instagram photo URLs expire; a failed background image just shows the letter. */
function Avatar({ src, size, name }: { src?: string; size: number; name: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-vt font-semibold text-vtx"
    >
      {name.replace(/^@/, "").charAt(0).toUpperCase()}
      {src && <span style={{ backgroundImage: `url("${src.replace(/"/g, "%22")}")` }} className="absolute inset-0 bg-cover bg-center" />}
    </span>
  );
}

function AccountCard({ a, isBrand }: { a: Analysis; isBrand: boolean }) {
  const bm = engagementBenchmark(a.followers, a.engagementRate);
  const stats: [string, string][] = [
    ["Followers", compact.format(a.followers)],
    ["Avg interactions", compact.format(Math.round(a.avgInteractions))],
    ["Engagement rate", pct(a.engagementRate)],
    ["Posts / week", a.postsPerWeek == null ? "–" : a.postsPerWeek.toFixed(1)],
  ];
  return (
    <div className={`rounded-2xl border p-4 ${isBrand ? "border-[1.5px] border-v bg-linear-to-b from-vt to-card" : "border-line"}`}>
      <div className="flex items-center gap-3">
        <Avatar src={a.avatar} size={44} name={a.username} />
        <div className="min-w-0">
          <a href={ig(a.username)} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:underline">
            @{a.username}
          </a>
          <span className={`text-xs font-medium ${isBrand ? "text-vtx" : "text-muted"}`}>{isBrand ? "Business" : "Competitor"}</span>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="text-lg font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">
        {a.aboveNormal.length} of {a.postsAnalysed} recent posts above normal
      </p>
      <p className="mt-1 text-xs text-muted">
        Industry benchmark ({bm.tier}): ~{(bm.typical * 100).toFixed(1)}%
        {bm.vsBenchmark != null && (
          <>
            {" · "}
            <span className={bm.vsBenchmark >= 1 ? "font-medium text-ok" : "font-medium text-w"}>
              {bm.vsBenchmark.toFixed(1)}× {bm.vsBenchmark >= 1 ? "above" : "below"}
            </span>
          </>
        )}
      </p>
    </div>
  );
}

function FormatMatrix({ accounts, brand }: { accounts: Analysis[]; brand: string }) {
  const formats = [...new Set(accounts.flatMap((a) => a.formats.map((f) => f.name)))];
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full text-sm">
        <thead className="bg-sunk text-left text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Format</th>
            {accounts.map((a) => (
              <th key={a.username} className={`px-3 py-2 font-medium ${a.username === brand ? "text-ok" : ""}`}>
                @{a.username}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {formats.map((name) => (
            <tr key={name} className="border-t border-line">
              <td className="px-3 py-2 font-medium">{name}</td>
              {accounts.map((a) => {
                const f = a.formats.find((x) => x.name === name);
                const best = f && a.formats.length > 1 && a.formats[0].name === name;
                return (
                  <td key={a.username} className="px-3 py-2 tabular-nums">
                    {f ? (
                      <>
                        <span className={best ? "font-semibold text-ok" : f.lift < 1 ? "text-muted" : ""}>
                          {lift(f.lift)}
                        </span>
                        <span className="ml-1 text-xs text-muted">({f.posts} posts)</span>
                      </>
                    ) : (
                      <span className="text-muted">not used</span>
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

/** Shown up to the cap; small counts stay exact ("352", not "351.8"). */
const count = (n: number) => compact.format(n < 1000 ? Math.round(n) : n);

function TopPosts({ a }: { a: Analysis }) {
  const posts = a.aboveNormal.slice(0, 6);
  return (
    <div className="grid gap-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Avatar src={a.avatar} size={32} name={a.username} />
        <a href={ig(a.username)} target="_blank" rel="noreferrer" className="font-semibold hover:text-vtx">
          @{a.username}
        </a>
        <span className="text-[13px] text-muted tabular-nums">
          {a.aboveNormal.length} of {a.postsAnalysed} posts above normal · a typical post gets {count(a.avgInteractions)} likes + comments
        </span>
      </div>
      {posts.length === 0 ? (
        <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-4 text-center text-[13px] text-muted">
          No post stands out; engagement is even across recent posts.
        </div>
      ) : (
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {posts.map((p, i) => (
            <li key={p.permalink ?? i} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
              <div className="flex items-center gap-2.5 text-sm whitespace-nowrap">
                <span className="rounded-full bg-vt px-2.5 py-0.5 text-xs font-medium text-vtx">{p.format}</span>
                <span className="font-semibold text-ok tabular-nums">{lift(p.lift)} average</span>
                <span className="min-w-0 truncate text-muted tabular-nums" title="Likes + comments">
                  {count(p.interactions)}
                </span>
                {p.paid && <span className="rounded-full bg-wb px-2.5 py-0.5 text-xs font-medium text-w">Paid</span>}
                {p.permalink && (
                  <a
                    href={p.permalink}
                    target="_blank"
                    rel="noreferrer"
                    title="Open post on Instagram"
                    aria-label="Open post on Instagram"
                    className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full border border-line2 text-ink2 hover:border-v hover:text-vtx"
                  >
                    <Icon name="ext" size={15} />
                  </a>
                )}
              </div>
              <p className={`line-clamp-2 min-h-[2lh] text-sm ${p.caption ? "text-muted" : "text-muted italic"}`}>{p.caption || "No caption"}</p>
              {p.permalink ? (
                <a
                  href={p.permalink}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${p.format.toLowerCase()} by @${a.username} on Instagram`}
                  className="group relative mt-auto block aspect-[4/5] overflow-hidden rounded-xl border border-line bg-sunk"
                >
                  {/* Under the picture: shown when Instagram returned none or its link has expired (older runs). */}
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[13px] text-muted">
                    <Icon name="insta" size={26} />
                    Open on Instagram
                  </span>
                  {p.thumb && (
                    <span
                      style={{ backgroundImage: `url("${p.thumb.replace(/"/g, "%22")}")` }}
                      className="absolute inset-0 bg-cover bg-center transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                  {p.thumb && (p.format === "Reel" || p.format === "Video") && (
                    <span className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition group-hover:bg-v">
                      <Icon name="play" size={24} className="ml-0.5 fill-current" />
                    </span>
                  )}
                </a>
              ) : (
                <div className="mt-auto flex items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-line2 px-3.5 py-3 text-[13px] text-muted">
                  <Icon name="alert" size={16} />
                  No preview: Instagram didn&apos;t return a link for this post.
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PaidPartnerships({ accounts }: { accounts: Analysis[] }) {
  const withPaid = accounts.filter((a) => a.paidPosts.length > 0);
  if (withPaid.length === 0) return null;
  return (
    <Section
      title="Paid partnerships"
      note="Sponsored posts, found from caption tags like #ad and #sponsored (Instagram's Graph API doesn't expose the Paid partnership label). Ranked by engagement against the account's average, with the creators tagged in each."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {withPaid.map((a) => (
          <div key={a.username}>
            <h3 className="mb-2 font-semibold">
              @{a.username} <span className="text-xs font-normal text-muted">({a.paidPosts.length} sponsored)</span>
            </h3>
            <ol className="grid gap-2">
              {a.paidPosts.slice(0, 5).map((p, i) => (
                <li key={p.permalink ?? i} className="rounded-[14px] border border-line bg-card p-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-vt px-2.5 py-0.5 text-xs font-medium text-vtx">{p.format}</span>
                    <span className="font-semibold tabular-nums text-ok">{lift(p.lift)} average</span>
                    <span className="tabular-nums text-muted">{compact.format(p.interactions)} interactions</span>
                    {p.permalink && (
                      <a href={p.permalink} target="_blank" rel="noreferrer" className="ml-auto text-xs font-semibold text-vtx hover:underline">
                        Open post
                      </a>
                    )}
                  </div>
                  {p.mentions.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.mentions.map((m) => (
                        <a key={m} href={ig(m)} target="_blank" rel="noreferrer" className="rounded-full bg-vt px-2.5 py-0.5 text-xs text-vtx hover:underline">
                          @{m}
                        </a>
                      ))}
                    </div>
                  )}
                  {p.caption && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.caption}</p>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Section>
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
          <span key={t} className="rounded-full bg-vt px-3 py-1 text-sm text-vtx">
            #{t}
          </span>
        ))}
      </div>
    </Section>
  );
}

function AdsCompare({ r, brand }: { r: Report; brand: string }) {
  const found = r.ads.filter((x) => x.ads?.total);
  if (found.length === 0) {
    const accounts = [r.brand, ...r.competitors].filter((a): a is Analysis => a !== null);
    const hasError = r.ads.some((x) => x.error);
    return (
      <div className="grid gap-3">
        <p className="text-sm text-muted">
          {hasError
            ? "Live ad data isn't set up, but you can browse each advertiser's ads yourself on Meta's public Ad Library (no login, all countries):"
            : "No ads returned by the API. Browse each advertiser's ads directly on Meta's public Ad Library (all countries, including non-EU):"}
        </p>
        <div className="flex flex-wrap gap-2">
          {accounts.map((a) => (
            <a
              key={a.username}
              href={adLibrary(a.name || a.username)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-line2 bg-card px-3.5 text-[13px] font-medium hover:border-v hover:text-vtx"
            >
              @{a.username}&apos;s ads ↗
            </a>
          ))}
        </div>
      </div>
    );
  }
  const rows: [string, (a: NonNullable<Report["ads"][number]["ads"]>) => string][] = [
    ["Facebook Page", (a) => a.pages.join(", ") || "\u2013"],
    ["Ads found", (a) => String(a.total)],
    ["Running now", (a) => String(a.active)],
    ["Started in last 30 days", (a) => String(a.startedLast30)],
    ["Median days running", (a) => (a.medianDays == null ? "\u2013" : String(a.medianDays))],
    ["Platforms", (a) => a.platforms.map((p) => `${p.tag} ${p.count}`).join(", ") || "\u2013"],
  ];
  return (
    <div className="grid gap-6">
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-sunk text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium" />
              {r.ads.map((x) => (
                <th key={x.username} className={`px-3 py-2 font-medium ${x.username === brand ? "text-ok" : ""}`}>
                  @{x.username}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-t border-line">
                <td className="px-3 py-2 font-medium">{label}</td>
                {r.ads.map((x) => (
                  <td key={x.username} className="px-3 py-2 tabular-nums">
                    {x.error ? (
                      <span className="text-xs text-w">{label === "Ads found" ? x.error : ""}</span>
                    ) : x.ads?.total ? (
                      value(x.ads)
                    ) : (
                      <span className="text-muted">{label === "Ads found" ? "none found" : ""}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {found.map((x) => (
          <div key={x.username}>
            <h3 className="mb-2 font-semibold">@{x.username}: longest-running ads</h3>
            <ol className="grid gap-2">
              {x.ads!.longestRunning.map((ad) => (
                <li key={ad.id} className="rounded-[14px] border border-line bg-card p-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold tabular-nums">{ad.days} days</span>
                    {ad.active && <span className="inline-flex items-center gap-1.5 rounded-full bg-okb px-2.5 py-0.5 text-xs font-medium text-ok"><span className="size-1.5 rounded-full bg-current" />Running</span>}
                    {ad.reach != null && <span className="tabular-nums text-muted">{compact.format(ad.reach)} EU reach</span>}
                    <span className="text-xs text-muted">{ad.platforms.join(", ")}</span>
                    <a href={`https://www.facebook.com/ads/library/?id=${ad.id}`} target="_blank" rel="noreferrer" className="ml-auto text-xs font-semibold text-vtx hover:underline">
                      Open ad
                    </a>
                  </div>
                  {ad.text && <p className="mt-1 line-clamp-2 text-sm text-muted">{ad.text}</p>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

function CreatorTable({ r, brand, businessId, shortlisted }: { r: Report; brand: string; businessId?: string; shortlisted?: Set<string> }) {
  if (r.creators.length === 0) return <p className="text-sm text-muted">No tagged accounts found in recent captions.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-sunk text-left text-xs text-muted">
          <tr>
            {["Account", "Tagged by", "Tagged them", "Paid tags", "Followers", "Eng. rate", "Shared hashtags", ...(businessId ? ["Shortlist"] : [])].map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.creators.map((c) => (
            <tr key={c.handle} className="border-t border-line align-top">
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <Avatar src={c.profile?.avatar} size={32} name={c.handle} />
                  <div className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <a href={ig(c.handle)} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                        @{c.handle}
                      </a>
                      {c.onVeel && <span className="rounded-full bg-okb px-1.5 py-0.5 text-[10px] font-semibold text-ok">On Veel</span>}
                    </span>
                    <div className="truncate text-xs text-muted">{c.profile ? c.profile.name : "Personal, private or not found"}</div>
                  </div>
                </div>
              </td>
              <td className="px-3 py-2">
                <div className="flex flex-wrap gap-1">
                  {c.mentionedBy.map((m) => (
                    <span
                      key={m}
                      className={`rounded-full px-2.5 py-0.5 text-xs ${
                        m === brand ? "bg-okb text-ok" : "bg-vt text-vtx"
                      }`}
                    >
                      @{m}
                    </span>
                  ))}
                </div>
              </td>
              <td className="px-3 py-2">
                {c.tagsBack.length ? (
                  <div className="flex flex-wrap gap-1">
                    {c.tagsBack.map((m) => (
                      <span key={m} className={`rounded-full px-2.5 py-0.5 text-xs ${m === brand ? "bg-okb text-ok" : "bg-vt text-vtx"}`}>
                        @{m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-muted">–</span>
                )}
              </td>
              <td className="px-3 py-2 tabular-nums">{c.paid || "–"}</td>
              <td className="px-3 py-2 tabular-nums">{c.profile ? compact.format(c.profile.followers) : "–"}</td>
              <td className="px-3 py-2 tabular-nums">{c.profile ? pct(c.profile.engagementRate) : "–"}</td>
              <td className="px-3 py-2 text-xs text-muted">
                {c.profile?.sharedHashtags.length ? c.profile.sharedHashtags.slice(0, 5).map((t) => `#${t}`).join(" ") : "–"}
              </td>
              {businessId && (
                <td className="px-3 py-2">
                  {shortlisted?.has(c.handle) ? (
                    <span className="text-xs text-ok">On shortlist</span>
                  ) : (
                    <form action={mutate}>
                      <input type="hidden" name="op" value="creator.add" />
                      <input type="hidden" name="id" value={businessId} />
                      <input type="hidden" name="handle" value={c.handle} />
                      <input type="hidden" name="back" value={`/businesses/${businessId}?tab=outcomes`} />
                      <button className="inline-flex h-8 items-center rounded-full bg-v px-3 text-xs font-medium text-white hover:bg-vh">Add</button>
                    </form>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
