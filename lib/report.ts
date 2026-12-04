import mongoose from "mongoose";
import { analyzeAccount, analyzeAds, creatorCandidates, type CsvRow } from "./analyze";
import { fetchAds } from "./ads";
import { fetchAccount } from "./instagram";
import { connectDb } from "./mongo";

const MAX_CREATORS = 15; // each one is a Business Discovery call

/** "Already on Veel?" — match handles against the Cerberus soft-creator replica (cerberus_creators). Optional: never fails the report. */
async function markOnVeel(creators: { handle: string; onVeel: boolean }[]) {
  if (creators.length === 0) return;
  try {
    await connectDb();
    const found = await mongoose.connection
      .collection("cerberus_creators")
      .find({ handle: { $in: creators.map((c) => c.handle) } }, { projection: { handle: 1 } })
      .toArray();
    const onVeel = new Set(found.map((d) => d.handle));
    for (const c of creators) c.onVeel = onVeel.has(c.handle);
  } catch {
    // Replica not synced / Mongo unavailable — leave onVeel false rather than break analysis.
  }
}

export async function buildReport(brand: string, competitors: string[]) {
  const results = await Promise.all([brand, ...competitors].map(fetchAccount));
  const accounts = results.flatMap((r) => (r.ok ? [analyzeAccount(r.account)] : []));
  const failed = results.flatMap((r) => (r.ok ? [] : [r]));
  const nicheTags = new Set(accounts.flatMap((a) => a.topHashtags.map((t) => t.tag)));

  const adsFor = Promise.all(
    accounts.map(async (a) => {
      const r = await fetchAds(a.username, a.name);
      return { username: a.username, error: r.ok ? null : r.error, ads: r.ok ? analyzeAds(r.ads) : null };
    }),
  );

  const own = new Set(accounts.map((a) => a.username));
  const creators = (
    await Promise.all(
      creatorCandidates(accounts)
        .slice(0, MAX_CREATORS)
        .map(async (c) => {
          const r = await fetchAccount(c.handle);
          if (!r.ok) return { ...c, tagsBack: [] as string[], onVeel: false, profile: null };
          const p = analyzeAccount(r.account);
          // Which of the business/competitors this creator tags back — a creator who tagged them, not just one they tagged.
          const tagsBack = [...new Set(p.mentions.map((m) => m.handle).filter((h) => own.has(h)))];
          return { ...c, tagsBack, onVeel: false, profile: { ...p, sharedHashtags: p.topHashtags.map((t) => t.tag).filter((t) => nicheTags.has(t)) } };
        }),
    )
  ).sort(
    // Creators who tag them back first, then by engagement: the warm, high-engagement ones lead.
    (x, y) =>
      Number(y.tagsBack.length > 0) - Number(x.tagsBack.length > 0) ||
      (y.profile?.engagementRate ?? -1) - (x.profile?.engagementRate ?? -1),
  );
  await markOnVeel(creators);

  return {
    brand: accounts.find((a) => a.username === brand) ?? null,
    competitors: accounts.filter((a) => a.username !== brand),
    failed,
    creators,
    ads: await adsFor,
    nicheTags: [...nicheTags],
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;

export function creatorCsvRows(report: Report): CsvRow[] {
  return report.creators.map((c) => ({
    username: c.handle,
    creator_full_name: c.profile?.name,
    bio: c.profile?.biography,
    followers_count: c.profile?.followers,
    primary_social_link: `https://www.instagram.com/${c.handle}/`,
    profile_picture_url: c.profile?.avatar,
    // Cerberus rounds this to a whole percent.
    engagement_rate: c.profile?.engagementRate != null ? (c.profile.engagementRate * 100).toFixed(2) : undefined,
    content_top_hashtags: c.profile?.topHashtags.map((t) => t.tag).join(";"),
    content_top_mentions: c.profile?.topMentions.map((t) => t.tag).join(";"),
    // High: tags the business back, has a paid partnership, or strong engagement (>= 3%).
    priority: c.tagsBack.length > 0 || c.paid > 0 || (c.profile?.engagementRate != null && c.profile.engagementRate >= 0.03) ? "High" : "Medium",
  }));
}
