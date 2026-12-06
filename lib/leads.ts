// Businesses hiring UGC creators, from job boards' official APIs (no scraping). Each one is a lead to pitch Veel to.
// No Next APIs here, so `node --test` can load it; fetch is injectable.

export type Lead = {
  source: SourceId;
  id: string;
  title: string;
  company: string;
  url: string;
  postedAt: string | null;
  snippet: string;
  pay: string;
  website?: string; // best-effort, pulled from the post text when present
  instagram?: string; // handle (no @)
  socials?: { platform: string; url: string }[];
};
export type SourceResult = { source: SourceId; ok: boolean; error: string; leads: Lead[]; fetchedAt: string };

/** Attribution links are required by Remotive's and Remote OK's API terms; keep them visible wherever leads are shown. */
export const SOURCES = [
  { id: "upwork", label: "Upwork", home: "https://www.upwork.com" },
  { id: "remotive", label: "Remotive", home: "https://remotive.com" },
  { id: "remoteok", label: "Remote OK", home: "https://remoteok.com" },
  { id: "arbeitnow", label: "Arbeitnow", home: "https://www.arbeitnow.com" },
  { id: "himalayas", label: "Himalayas", home: "https://himalayas.app" },
  { id: "adzuna", label: "Adzuna", home: "https://www.adzuna.com" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

/** A post counts as a UGC lead when its title or text mentions UGC or user-generated content. */
export const UGC = /\bugc\b|user[\s-]generated[\s-]content/i;

export const stripHtml = (html: string) =>
  html
    // Some boards send escaped HTML (&lt;p&gt;); unescape the brackets first so those tags are stripped too.
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const snip = (html: string) => {
  const t = stripHtml(html ?? "");
  return t.length > 280 ? `${t.slice(0, 277)}…` : t;
};
const isoOrNull = (v: unknown) => {
  const d = typeof v === "number" ? new Date(v * 1000) : typeof v === "string" && v ? new Date(v) : null;
  return d && !isNaN(d.getTime()) ? d.toISOString() : null;
};
const UA = { "user-agent": "VeelProspector/1.0 (internal sales tool)", accept: "application/json" };
type F = typeof fetch;

async function getJson(f: F, url: string, init: RequestInit = {}) {
  const res = await f(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Job-board domains, ATS/apply hosts and link shorteners — never the brand's own site.
const SKIP_HOST = /remotive\.com|remoteok\.com|arbeitnow\.com|himalayas\.app|adzuna|upwork\.com|greenhouse\.io|lever\.co|workable\.com|ashbyhq\.com|bamboohr\.com|recruitee|jobs\.|bit\.ly|goo\.gl|t\.co|lnkd\.in|w3\.org|schema\.org|gravatar|google\.com|mailto/i;
const PLATFORM = (host: string) =>
  /instagram\.com|instagr\.am/.test(host) ? "instagram"
  : /tiktok\.com/.test(host) ? "tiktok"
  : /youtube\.com|youtu\.be/.test(host) ? "youtube"
  : /facebook\.com|fb\.com/.test(host) ? "facebook"
  : /twitter\.com|x\.com/.test(host) ? "x"
  : /linkedin\.com/.test(host) ? "linkedin"
  : "";

/** Best-effort website + socials pulled from a job post's raw text (hrefs survive in the raw HTML). */
export function extractSocials(text: string) {
  const urls = [...new Set((text.match(/https?:\/\/[^\s"'<>)\]]+/gi) ?? []).map((u) => u.replace(/[.,)\]]+$/, "")))];
  const socials: { platform: string; url: string }[] = [];
  let website = "";
  let instagram = "";
  const seen = new Set<string>();
  for (const url of urls) {
    const host = url.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    const platform = PLATFORM(host);
    if (platform) {
      if (platform === "instagram" && !instagram) {
        const m = url.match(/(?:instagram\.com|instagr\.am)\/([a-z0-9._]{2,30})/i);
        if (m) instagram = m[1].toLowerCase();
      }
      if (!seen.has(platform)) {
        seen.add(platform);
        socials.push({ platform, url });
      }
    } else if (!website && !SKIP_HOST.test(host)) {
      website = url;
    }
  }
  return { ...(website ? { website } : {}), ...(instagram ? { instagram } : {}), ...(socials.length ? { socials } : {}) };
}

type Raw = Record<string, unknown>;
/** A lead plus the text the UGC filter reads (title, tags, full description). */
type Found = Lead & { _text: string };
const s = (v: unknown) => (v == null ? "" : String(v));

/** Remotive: GET /api/remote-jobs?search=… Their terms ask for at most a few calls a day, hence the cache below. */
async function remotive(f: F): Promise<Found[]> {
  const body = await getJson(f, "https://remotive.com/api/remote-jobs?search=ugc");
  return ((body?.jobs ?? []) as Raw[]).map((j) => ({
    source: "remotive" as const,
    id: s(j.id),
    title: s(j.title),
    company: s(j.company_name),
    url: s(j.url),
    postedAt: isoOrNull(j.publication_date),
    snippet: snip(s(j.description)),
    pay: s(j.salary),
    _text: `${s(j.title)} ${s(j.description)}`,
  }));
}

/** Remote OK: GET /api returns every recent job; the first element is their legal notice, not a job. No search param. */
async function remoteok(f: F): Promise<Found[]> {
  const body = (await getJson(f, "https://remoteok.com/api")) as Raw[];
  return (Array.isArray(body) ? body : [])
    .filter((j) => j && j.id != null && !("legal" in j))
    .map((j) => {
      const min = Number(j.salary_min) || 0;
      const max = Number(j.salary_max) || 0;
      return {
        source: "remoteok" as const,
        id: s(j.id),
        title: s(j.position),
        company: s(j.company),
        url: s(j.url),
        postedAt: isoOrNull(j.date) ?? isoOrNull(j.epoch),
        snippet: snip(s(j.description)),
        pay: min || max ? `$${min.toLocaleString("en")}–$${max.toLocaleString("en")}` : "",
        _text: `${s(j.position)} ${(Array.isArray(j.tags) ? j.tags : []).join(" ")} ${s(j.description)}`,
      };
    });
}

/** Arbeitnow: GET /api/job-board-api, newest jobs first. shortcut: reads page 1 only; follow `links.next` if leads are thin. */
async function arbeitnow(f: F): Promise<Found[]> {
  const body = await getJson(f, "https://www.arbeitnow.com/api/job-board-api");
  return ((body?.data ?? []) as Raw[]).map((j) => ({
    source: "arbeitnow" as const,
    id: s(j.slug),
    title: s(j.title),
    company: s(j.company_name),
    url: s(j.url),
    postedAt: isoOrNull(j.created_at),
    snippet: snip(s(j.description)),
    pay: "",
    _text: `${s(j.title)} ${(Array.isArray(j.tags) ? j.tags : []).join(" ")} ${s(j.description)}`,
  }));
}

/** Himalayas: GET /jobs/api (free, no key), newest first. */
async function himalayas(f: F): Promise<Found[]> {
  const body = await getJson(f, "https://himalayas.app/jobs/api?limit=50");
  return ((body?.jobs ?? []) as Raw[]).map((j) => {
    const min = Number(j.minSalary) || 0;
    const max = Number(j.maxSalary) || 0;
    return {
      source: "himalayas" as const,
      id: s(j.guid) || s(j.applicationLink),
      title: s(j.title),
      company: s(j.companyName),
      url: s(j.applicationLink) || s(j.guid),
      postedAt: isoOrNull(j.pubDate),
      snippet: snip(s(j.excerpt) || s(j.description)),
      pay: min || max ? `${s(j.currency) || "$"}${min.toLocaleString("en")}–${max.toLocaleString("en")}` : "",
      _text: `${s(j.title)} ${(Array.isArray(j.categories) ? j.categories : []).join(" ")} ${s(j.description)}`,
    };
  });
}

/** Adzuna: aggregates many job boards. Free tier (register at developer.adzuna.com) needs ADZUNA_APP_ID + ADZUNA_APP_KEY. */
async function adzuna(f: F, env: Record<string, string | undefined>): Promise<Found[]> {
  const id = env.ADZUNA_APP_ID;
  const key = env.ADZUNA_APP_KEY;
  if (!id || !key) throw new Error("Not set up: add ADZUNA_APP_ID and ADZUNA_APP_KEY (free at developer.adzuna.com) to .env.local");
  const country = env.ADZUNA_COUNTRY || "us";
  if (!/^[a-z]{2}$/.test(country)) throw new Error("ADZUNA_COUNTRY must be a 2-letter country code");
  const qs = new URLSearchParams({ app_id: id, app_key: key, results_per_page: "50", what: "UGC", "content-type": "application/json" });
  const body = await getJson(f, `https://api.adzuna.com/v1/api/jobs/${country}/search/1?${qs}`);
  return ((body?.results ?? []) as Raw[]).map((j) => {
    const company = (j.company ?? {}) as Raw;
    const min = Number(j.salary_min) || 0;
    const max = Number(j.salary_max) || 0;
    return {
      source: "adzuna" as const,
      id: s(j.id),
      title: s(j.title),
      company: s(company.display_name),
      url: s(j.redirect_url),
      postedAt: isoOrNull(j.created),
      snippet: snip(s(j.description)),
      pay: min || max ? `$${Math.round(min).toLocaleString("en")}–$${Math.round(max).toLocaleString("en")}` : "",
      _text: `${s(j.title)} ${s(j.description)}`,
    };
  });
}

// shortcut: Upwork's GraphQL schema docs were not reachable when this was written (HTTP 403), so this query and its field
// names are unverified. Endpoint and token URL are from Upwork's official SDK. Check against the API explorer once you have keys.
const UPWORK_QUERY = `query ($filter: MarketplaceJobPostingsSearchFilter) {
  marketplaceJobPostingsSearch(marketPlaceJobFilter: $filter, searchType: USER_JOBS_SEARCH, sortAttributes: [{ field: RECENCY }]) {
    edges { node { id ciphertext title description createdDateTime amount { displayValue } client { companyName } } }
  }
}`;

/** Upwork: official GraphQL API. Needs an OAuth2 access token (UPWORK_ACCESS_TOKEN) from an approved Upwork API key. */
async function upwork(f: F, env: Record<string, string | undefined>): Promise<Found[]> {
  const token = env.UPWORK_ACCESS_TOKEN;
  if (!token) throw new Error("Not set up: add UPWORK_ACCESS_TOKEN (Upwork API key, OAuth2) to .env.local");
  const body = await getJson(f, "https://api.upwork.com/graphql", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(env.UPWORK_TENANT_ID ? { "X-Upwork-API-TenantId": env.UPWORK_TENANT_ID } : {}),
    },
    body: JSON.stringify({ query: UPWORK_QUERY, variables: { filter: { searchExpression_eq: "UGC", pagination_eq: { after: "0", first: 50 } } } }),
  });
  if (body?.errors?.length) throw new Error(`Upwork: ${body.errors[0].message}`);
  return ((body?.data?.marketplaceJobPostingsSearch?.edges ?? []) as Raw[]).map(({ node }) => {
    const j = (node ?? {}) as Raw;
    const client = (j.client ?? {}) as Raw;
    const amount = (j.amount ?? {}) as Raw;
    return {
      source: "upwork" as const,
      id: s(j.id),
      title: s(j.title),
      company: s(client.companyName) || "Upwork client",
      url: j.ciphertext ? `https://www.upwork.com/jobs/${s(j.ciphertext)}` : "https://www.upwork.com/nx/search/jobs/?q=UGC",
      postedAt: isoOrNull(j.createdDateTime),
      snippet: snip(s(j.description)),
      pay: s(amount.displayValue),
      _text: `${s(j.title)} ${s(j.description)}`,
    };
  });
}

const FETCHERS: Record<SourceId, (f: F, env: Record<string, string | undefined>) => Promise<Found[]>> = {
  upwork,
  remotive: (f) => remotive(f),
  remoteok: (f) => remoteok(f),
  arbeitnow: (f) => arbeitnow(f),
  himalayas: (f) => himalayas(f),
  adzuna,
};

/** Fetches one source and keeps only UGC posts. A failure becomes an error on that source, never an exception. */
export async function fetchSource(id: SourceId, opt: { fetch?: F; env?: Record<string, string | undefined> } = {}): Promise<SourceResult> {
  const fetchedAt = new Date().toISOString();
  try {
    const all = await FETCHERS[id](opt.fetch ?? fetch, opt.env ?? process.env);
    const leads: Lead[] = all.filter((l) => UGC.test(l._text)).map(({ _text, ...l }) => ({ ...l, ...extractSocials(_text) }));
    return { source: id, ok: true, error: "", leads, fetchedAt };
  } catch (e) {
    return { source: id, ok: false, error: (e as Error).message, leads: [], fetchedAt };
  }
}

// shortcut: per-process cache; fine for one server. Use a shared cache (Mongo or "use cache: remote") if this runs serverless.
const TTL_MS = 6 * 60 * 60 * 1000; // Remotive asks for at most ~4 calls a day
const RETRY_MS = 10 * 60 * 1000; // a failed source is retried after 10 minutes, not on every page view
const cache = new Map<SourceId, { at: number; result: SourceResult }>();

/** UGC leads from every source (or one), newest first, optionally filtered by text. Results are cached for 6 hours. */
export async function listLeads(
  q: { source?: string; q?: string } = {},
  opt: { fetch?: F; env?: Record<string, string | undefined>; now?: number; fresh?: boolean } = {},
) {
  const now = opt.now ?? Date.now();
  const ids = SOURCES.map((x) => x.id).filter((id) => !q.source || id === q.source);
  const results = await Promise.all(
    ids.map(async (id) => {
      const hit = cache.get(id);
      if (hit && !opt.fresh && now - hit.at < (hit.result.ok ? TTL_MS : RETRY_MS)) return hit.result;
      const result = await fetchSource(id, opt);
      cache.set(id, { at: now, result });
      return result;
    }),
  );
  const text = (q.q ?? "").trim().toLowerCase();
  const leads = results
    .flatMap((r) => r.leads)
    .filter((l) => !text || `${l.title} ${l.company} ${l.snippet}`.toLowerCase().includes(text))
    .sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? ""));
  return { leads, sources: results.map(({ leads: l, ...r }) => ({ ...r, count: l.length })) };
}

/** For tests. */
export const clearLeadCache = () => cache.clear();
