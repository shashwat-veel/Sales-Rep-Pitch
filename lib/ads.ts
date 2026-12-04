import { cacheLife } from "next/cache";
import { matchPages, type Ad } from "./analyze";

// Meta Ad Library API. Ads that aren't about politics are only returned when shown in the EU (DSA), so search every EU country.
const GRAPH = "https://graph.facebook.com/v24.0";
const EU = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");
// Not ad_snapshot_url: it embeds our access token.
const FIELDS =
  "id,page_id,page_name,ad_delivery_start_time,ad_delivery_stop_time,ad_creative_bodies,ad_creative_link_titles,publisher_platforms,eu_total_reach";

const SETUP =
  "Ad Library API not set up: confirm your identity at facebook.com/ID, then put a user token from an app you own in META_ADS_TOKEN (see README).";

export type AdsResult = { ok: true; ads: Ad[] } | { ok: false; error: string };

async function archive(params: Record<string, string>, token: string): Promise<Ad[]> {
  const qs = new URLSearchParams({
    ad_type: "ALL",
    ad_active_status: "ALL",
    ad_reached_countries: JSON.stringify(EU),
    fields: FIELDS,
    limit: "200", // ponytail: first page only; follow paging.next if brands with 200+ ads matter
    access_token: token,
    ...params,
  });
  const res = await fetch(`${GRAPH}/ads_archive?${qs}`);
  const body = await res.json();
  if (!res.ok || body.error) {
    const msg: string = body.error?.error_user_msg ?? body.error?.message ?? `Ad Library returned HTTP ${res.status}`;
    throw new Error(msg.includes("ads/library/api") ? SETUP : msg);
  }
  return body.data ?? [];
}

/** Ads run by the Facebook Page whose name matches the IG handle or display name. */
export async function fetchAds(username: string, name?: string): Promise<AdsResult> {
  "use cache";
  // Its own token: the IG token is usually not approved for the Ad Library API.
  const token = process.env.META_ADS_TOKEN;
  if (!token) {
    cacheLife("seconds");
    return { ok: false, error: SETUP };
  }
  try {
    // Ad Library looks up Page IDs, not IG handles: find the Page by name first.
    // ponytail: name match can miss Pages named differently; accept a Page ID input if that happens often.
    const pageIds = matchPages(await archive({ search_terms: name || username }, token), [username, name]);
    const ads = pageIds.length ? await archive({ search_page_ids: JSON.stringify(pageIds.slice(0, 10)) }, token) : [];
    cacheLife("hours");
    return { ok: true, ads };
  } catch (e) {
    cacheLife("seconds");
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}
