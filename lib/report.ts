import { analyzeAccount, creatorCandidates, type CsvRow } from "./analyze";
import { fetchAccount } from "./instagram";

const MAX_CREATORS = 15; // each one is a Business Discovery call

export async function buildReport(brand: string, competitors: string[]) {
  const results = await Promise.all([brand, ...competitors].map(fetchAccount));
  const accounts = results.flatMap((r) => (r.ok ? [analyzeAccount(r.account)] : []));
  const failed = results.flatMap((r) => (r.ok ? [] : [r]));
  const nicheTags = new Set(accounts.flatMap((a) => a.topHashtags.map((t) => t.tag)));

  const creators = await Promise.all(
    creatorCandidates(accounts)
      .slice(0, MAX_CREATORS)
      .map(async (c) => {
        const r = await fetchAccount(c.handle);
        if (!r.ok) return { ...c, profile: null };
        const p = analyzeAccount(r.account);
        return { ...c, profile: { ...p, sharedHashtags: p.topHashtags.map((t) => t.tag).filter((t) => nicheTags.has(t)) } };
      }),
  );

  return {
    brand: accounts.find((a) => a.username === brand) ?? null,
    competitors: accounts.filter((a) => a.username !== brand),
    failed,
    creators,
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
    priority: c.mentionedBy.length > 1 || c.paid > 0 ? "High" : "Medium",
  }));
}
