import { cacheLife } from "next/cache";
import { HANDLE, type Account } from "./analyze";

// Same Graph API version and Business Discovery call Cerberus uses (InstagramFieldExtensions.cs), plus permalink/website.
const GRAPH = "https://graph.facebook.com/v24.0";
const fields = (handle: string) =>
  `business_discovery.username(${handle}){username,name,biography,website,followers_count,profile_picture_url,` +
  `media.limit(50){caption,like_count,comments_count,timestamp,media_type,media_product_type,permalink,media_url,thumbnail_url}}`;

export type FetchResult = { ok: true; account: Account } | { ok: false; handle: string; error: string };

/** Public profile + last 50 posts of a business/creator account. Personal or private accounts return an error. */
export async function fetchAccount(handle: string): Promise<FetchResult> {
  "use cache";
  const fail = (error: string): FetchResult => {
    cacheLife("seconds"); // don't pin a transient failure for hours
    return { ok: false, handle, error };
  };

  if (!HANDLE.test(handle)) return fail("Invalid Instagram handle");
  const { IG_USER_ID, IG_ACCESS_TOKEN } = process.env;
  if (!IG_USER_ID || !IG_ACCESS_TOKEN) return fail("Set IG_USER_ID and IG_ACCESS_TOKEN in .env.local");

  try {
    const res = await fetch(`${GRAPH}/${IG_USER_ID}?${new URLSearchParams({ fields: fields(handle), access_token: IG_ACCESS_TOKEN })}`);
    const body = await res.json();
    if (!res.ok || body.error) {
      return fail(body.error?.error_user_msg ?? body.error?.message ?? `Instagram returned HTTP ${res.status}`);
    }
    cacheLife("hours"); // ponytail: in-memory per server; use "use cache: remote" if this runs serverless
    const d = body.business_discovery;
    return { ok: true, account: { ...d, posts: d.media?.data ?? [] } };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Network error");
  }
}
