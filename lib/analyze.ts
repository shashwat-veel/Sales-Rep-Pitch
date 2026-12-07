// Pure analysis of Instagram Business Discovery data. No imports, so `node --test` can load it directly.

export type Post = {
  caption?: string;
  like_count?: number; // absent when the owner hides likes
  comments_count?: number;
  timestamp: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  media_url?: string; // images and carousels; omitted for some videos
  thumbnail_url?: string; // videos and reels
};

export type Account = {
  username: string;
  name?: string;
  biography?: string;
  website?: string;
  followers_count?: number;
  profile_picture_url?: string;
  posts: Post[];
};

export const HANDLE = /^[a-z0-9._]{1,30}$/;
const HASHTAG = /#([\p{L}\p{N}_]+)/gu;
const MENTION = /@([a-z0-9._]{1,30})/gi;
const PAID = /#(ad|ads|sponsored|paidpartnership|partner|collab|gifted)\b/i;
// Same rule as Cerberus CreatorAnalysis: a post beats the account's average by 50%.
const ABOVE_NORMAL = 1.5;

/** "@Brand, @rival1 rival2, instagram.com/rival3/" -> ["brand", "rival1", "rival2", "rival3"]; invalid handles dropped. */
export function parseHandles(input: string | undefined | null): string[] {
  const handles = (input ?? "")
    .split(/[\s,]+/)
    .map((h) =>
      h
        .replace(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/([^/?#]+).*$/i, "$1")
        .replace(/^@/, "")
        .toLowerCase(),
    )
    .filter((h) => HANDLE.test(h));
  return [...new Set(handles)];
}

export function tags(caption = "") {
  return {
    hashtags: [...caption.matchAll(HASHTAG)].map((m) => m[1].toLowerCase()),
    mentions: [...caption.matchAll(MENTION)].map((m) => m[1].toLowerCase().replace(/\.+$/, "")),
    paid: PAID.test(caption),
  };
}

export function formatOf(p: Post) {
  if (p.media_product_type === "REELS") return "Reel";
  if (p.media_type === "CAROUSEL_ALBUM") return "Carousel";
  if (p.media_type === "VIDEO") return "Video";
  return "Image";
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

function top(items: string[], n: number) {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i, (counts.get(i) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, n).map(([tag, count]) => ({ tag, count }));
}

export function analyzeAccount(a: Account) {
  const posts = a.posts.map((p) => ({
    caption: p.caption ?? "",
    permalink: p.permalink,
    // CDN link that expires after some days; the UI falls back to a placeholder.
    thumb: p.thumbnail_url ?? p.media_url,
    timestamp: p.timestamp,
    format: formatOf(p),
    interactions: (p.like_count ?? 0) + (p.comments_count ?? 0),
    ...tags(p.caption),
  }));
  const avg = mean(posts.map((p) => p.interactions));
  const lift = (x: number) => (avg ? x / avg : 0);

  const formats = Object.entries(Object.groupBy(posts, (p) => p.format))
    .map(([name, ps = []]) => {
      const avgInteractions = mean(ps.map((p) => p.interactions));
      return { name, posts: ps.length, avgInteractions, lift: lift(avgInteractions) };
    })
    .sort((x, y) => y.lift - x.lift);

  const times = posts.map((p) => Date.parse(p.timestamp)).filter(Number.isFinite);
  const spanWeeks = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / (7 * 864e5) : 0;

  return {
    username: a.username.toLowerCase(),
    name: a.name,
    biography: a.biography,
    website: a.website,
    avatar: a.profile_picture_url,
    followers: a.followers_count ?? 0,
    postsAnalysed: posts.length,
    avgInteractions: avg,
    engagementRate: a.followers_count ? avg / a.followers_count : null,
    postsPerWeek: spanWeeks ? (posts.length - 1) / spanWeeks : null,
    aboveNormal: posts
      .filter((p) => p.interactions > avg * ABOVE_NORMAL)
      .sort((x, y) => y.interactions - x.interactions)
      .map((p) => ({ ...p, lift: lift(p.interactions) })),
    formats,
    paidPosts: posts
      .filter((p) => p.paid)
      .map((p) => ({ format: p.format, interactions: p.interactions, lift: lift(p.interactions), caption: p.caption, permalink: p.permalink, mentions: p.mentions }))
      .sort((x, y) => y.interactions - x.interactions),
    topHashtags: top(posts.flatMap((p) => p.hashtags), 15),
    topMentions: top(posts.flatMap((p) => p.mentions), 15),
    mentions: posts.flatMap((p) => p.mentions.map((handle) => ({ handle, paid: p.paid }))),
  };
}

export type Analysis = ReturnType<typeof analyzeAccount>;

/** Accounts tagged by the brand or competitors, most widely tagged first. */
export function creatorCandidates(analyses: Analysis[]) {
  const own = new Set(analyses.map((a) => a.username));
  const byHandle = new Map<string, { handle: string; mentionedBy: Set<string>; mentions: number; paid: number }>();
  for (const a of analyses) {
    for (const m of a.mentions) {
      if (own.has(m.handle)) continue;
      const c = byHandle.get(m.handle) ?? { handle: m.handle, mentionedBy: new Set<string>(), mentions: 0, paid: 0 };
      c.mentionedBy.add(a.username);
      c.mentions++;
      if (m.paid) c.paid++;
      byHandle.set(m.handle, c);
    }
  }
  return [...byHandle.values()]
    .map((c) => ({ ...c, mentionedBy: [...c.mentionedBy] }))
    .sort((x, y) => y.mentionedBy.length - x.mentionedBy.length || y.paid - x.paid || y.mentions - x.mentions);
}

/** Columns match Cerberus CreateSoftUserDTO, so the data team can upload the file as-is. */
const CSV_COLUMNS = [
  "username",
  "creator_full_name",
  "bio",
  "followers_count",
  "primary_social_link",
  "profile_picture_url",
  "engagement_rate",
  "content_top_hashtags",
  "content_top_mentions",
  "priority",
] as const;

export type CsvRow = Partial<Record<(typeof CSV_COLUMNS)[number], string | number>>;

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function toSoftUserCsv(rows: CsvRow[]) {
  return [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(","))].join("\n");
}

// ---- Meta Ad Library ----

export type Ad = {
  id: string;
  page_id?: string;
  page_name?: string;
  ad_delivery_start_time?: string;
  ad_delivery_stop_time?: string; // absent while the ad is still running
  ad_creative_bodies?: string[];
  ad_creative_link_titles?: string[];
  publisher_platforms?: string[];
  eu_total_reach?: number;
};

const slug = (s = "") => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Page IDs whose page name matches the IG handle or display name ("The Glow Co." matches @theglowco). */
export function matchPages(ads: Ad[], names: (string | undefined)[]) {
  const wanted = new Set(names.map(slug).filter(Boolean));
  return [...new Set(ads.filter((a) => a.page_id && wanted.has(slug(a.page_name))).map((a) => a.page_id!))];
}

const DAY = 864e5;

export function analyzeAds(ads: Ad[], now = Date.now()) {
  const rows = ads.map((a) => {
    const start = Date.parse(a.ad_delivery_start_time ?? "");
    const active = !a.ad_delivery_stop_time;
    const end = active ? now : Date.parse(a.ad_delivery_stop_time!);
    return {
      id: a.id,
      text: a.ad_creative_bodies?.[0] ?? a.ad_creative_link_titles?.[0] ?? "",
      platforms: a.publisher_platforms ?? [],
      active,
      start: a.ad_delivery_start_time,
      days: Number.isFinite(start) && Number.isFinite(end) ? Math.max(1, Math.round((end - start) / DAY)) : 0,
      reach: a.eu_total_reach ?? null,
    };
  });
  const days = rows.map((r) => r.days).sort((x, y) => x - y);
  return {
    pages: [...new Set(ads.map((a) => a.page_name).filter(Boolean))] as string[],
    total: rows.length,
    active: rows.filter((r) => r.active).length,
    startedLast30: rows.filter((r) => now - Date.parse(r.start ?? "") <= 30 * DAY).length,
    medianDays: days.length ? days[Math.floor(days.length / 2)] : null,
    platforms: top(rows.flatMap((r) => r.platforms), 5),
    longestRunning: rows.toSorted((x, y) => y.days - x.days).slice(0, 5),
  };
}

export type AdsAnalysis = ReturnType<typeof analyzeAds>;
