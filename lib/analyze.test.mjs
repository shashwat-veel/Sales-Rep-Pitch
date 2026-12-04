// Run: npm test   (Node 24 strips the TypeScript types itself)
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHandles, tags, analyzeAccount, creatorCandidates, toSoftUserCsv } from "./analyze.ts";

test("parseHandles cleans, dedupes and drops invalid input", () => {
  assert.deepEqual(parseHandles(" @Brand, rival1  @rival1 bad/handle "), ["brand", "rival1"]);
  assert.deepEqual(parseHandles(undefined), []);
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
    posts: [post(10), post(10), post(10), post(70, { media_product_type: "REELS", caption: "@creator1 #ad" })],
  });
  assert.equal(a.avgInteractions, 25);
  assert.equal(a.engagementRate, 0.025);
  assert.equal(a.aboveNormal.length, 1);
  assert.equal(a.aboveNormal[0].lift, 70 / 25);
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
