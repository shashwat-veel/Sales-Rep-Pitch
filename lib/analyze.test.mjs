// Run: npm test   (Node 24 strips the TypeScript types itself)
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHandles, tags, analyzeAccount, creatorCandidates, toSoftUserCsv, matchPages, analyzeAds } from "./analyze.ts";

test("parseHandles cleans, dedupes and drops invalid input", () => {
  assert.deepEqual(parseHandles(" @Brand, rival1  @rival1 bad/handle "), ["brand", "rival1"]);
  assert.deepEqual(parseHandles(undefined), []);
  assert.deepEqual(parseHandles("https://www.instagram.com/Glow.Co/?hl=en, instagram.com/rival_2, https://example.com/x"), ["glow.co", "rival_2"]);
});

test("tags pulls hashtags, mentions and paid markers", () => {
  const t = tags("Glow up with @Jane.Doe. #Skincare #ad");
  assert.deepEqual(t.hashtags, ["skincare", "ad"]);
  assert.deepEqual(t.mentions, ["jane.doe"]);
  assert.equal(t.paid, true);
  assert.equal(tags("no markers here").paid, false);
});

const post = (likes, extra = {}) => ({ like_count: likes, comments_count: 0, timestamp: "2026-11-01T00:00:00+0000", ...extra });

test("analyzeAccount flags posts 50% above the account average", () => {
  const a = analyzeAccount({
    username: "Brand",
    followers_count: 1000,
    posts: [post(10), post(10), post(10), post(70, { media_product_type: "REELS", caption: "@creator1 #ad", thumbnail_url: "https://cdn/t.jpg", media_url: "https://cdn/v.mp4" })],
  });
  assert.equal(a.avgInteractions, 25);
  assert.equal(a.engagementRate, 0.025);
  assert.equal(a.aboveNormal.length, 1);
  assert.equal(a.aboveNormal[0].lift, 70 / 25);
  assert.equal(a.aboveNormal[0].thumb, "https://cdn/t.jpg", "video thumbnail preferred over the video file");
  assert.equal(a.formats[0].name, "Reel");
});

test("creatorCandidates ranks handles tagged by more accounts first and skips own handles", () => {
  const brand = analyzeAccount({ username: "brand", posts: [post(1, { caption: "@solo @shared @rival" })] });
  const rival = analyzeAccount({ username: "rival", posts: [post(1, { caption: "@shared #sponsored" })] });
  const c = creatorCandidates([brand, rival]);
  assert.deepEqual(c.map((x) => x.handle), ["shared", "solo"]);
  assert.deepEqual(c[0].mentionedBy, ["brand", "rival"]);
  assert.equal(c[0].paid, 1);
});

test("toSoftUserCsv quotes cells with commas and quotes", () => {
  const csv = toSoftUserCsv([{ username: "jane", bio: 'Hi, I\'m "Jane"', priority: "High" }]);
  assert.equal(csv.split("\n")[1], 'jane,,"Hi, I\'m ""Jane""",,,,,,,High');
});

test("matchPages keeps pages whose name matches the handle or display name", () => {
  const ads = [
    { id: "1", page_id: "p1", page_name: "The Glow Co." },
    { id: "2", page_id: "p2", page_name: "Glow Reseller" },
    { id: "3", page_id: "p1", page_name: "The Glow Co." },
  ];
  assert.deepEqual(matchPages(ads, ["theglowco", undefined]), ["p1"]);
});

test("analyzeAds counts active ads, recent launches and run length", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const a = analyzeAds(
    [
      { id: "old", ad_delivery_start_time: "2026-09-01", ad_delivery_stop_time: "2026-09-11", publisher_platforms: ["facebook"] },
      { id: "long", ad_delivery_start_time: "2026-06-04", publisher_platforms: ["instagram", "facebook"] },
      { id: "new", ad_delivery_start_time: "2026-11-25", ad_creative_bodies: ["Try it"], publisher_platforms: ["instagram"] },
    ],
    now,
  );
  assert.equal(a.total, 3);
  assert.equal(a.active, 2);
  assert.equal(a.startedLast30, 1);
  assert.equal(a.medianDays, 10);
  assert.deepEqual(a.longestRunning.map((r) => r.id), ["long", "old", "new"]);
  assert.equal(a.longestRunning[2].text, "Try it");
  assert.deepEqual(a.platforms[0], { tag: "facebook", count: 2 });
});

test("analyzeAccount collects paid posts with their creators, ranked by engagement", () => {
  const a = analyzeAccount({
    username: "brand",
    followers_count: 1000,
    posts: [
      post(10, { caption: "just vibes" }),
      post(80, { caption: "love this @creatorbig #ad", media_product_type: "REELS" }),
      post(30, { caption: "@creatorsmall #sponsored" }),
    ],
  });
  assert.deepEqual(a.paidPosts.map((p) => p.mentions[0]), ["creatorbig", "creatorsmall"]);
  assert.equal(a.paidPosts[0].format, "Reel");
  assert.equal(a.paidPosts[0].interactions, 80);
});
