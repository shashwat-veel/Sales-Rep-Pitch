// Gemini talking points: facts sent, request shape, and output checks. No network: fetch is faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeAccount } from "./analyze.ts";
import { generatePitch, parsePitch, pitchFacts } from "./pitch.ts";

const post = (caption, likes, media_type = "IMAGE") => ({ caption, like_count: likes, comments_count: 0, timestamp: "2026-11-01T10:00:00Z", media_type });
const report = {
  brand: analyzeAccount({ username: "beanhouse", followers_count: 1000, posts: [post("#coffee how to brew", 90, "VIDEO"), post("sale", 10), post("cup", 10)] }),
  competitors: [analyzeAccount({ username: "rivalbeans", followers_count: 900, posts: [post("@latteart unboxing", 60)] })],
  failed: [{ ok: false, handle: "gonebeans", error: "Not found" }],
  creators: [{ handle: "latteart", mentionedBy: ["rivalbeans"], mentions: 1, paid: 0, profile: null }],
  nicheTags: ["coffee"],
};
const good = { summary: "Reels do best.", talkingPoints: ["Your Reels get 2.6× your usual engagement."], gap: "", creatorAngle: "How-to Reels." };
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test("facts carry only rounded numbers from the report", () => {
  const f = pitchFacts(report);
  assert.equal(f.business.handle, "beanhouse");
  assert.equal(f.business.engagementRatePercent, 3.67);
  assert.ok(f.business.formats.every((x) => typeof x.timesUsual === "number"));
  assert.deepEqual(f.competitorsNotFound, ["gonebeans"]);
  assert.deepEqual(f.creatorsTagged[0], { handle: "latteart", taggedBy: ["rivalbeans"], followers: null, paidPartnershipTags: 0 });
});

test("generatePitch sends the key in a header and JSON schema, and parses the reply", async () => {
  let seen;
  const fetch = async (url, init) => {
    seen = { url, init };
    return reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] })();
  };
  const p = await generatePitch(pitchFacts(report), { apiKey: "k", model: "m1", fetch });
  assert.equal(p.summary, "Reels do best.");
  assert.equal(p.model, "m1");
  assert.match(seen.url, /models\/m1:generateContent$/);
  assert.equal(seen.init.headers["x-goog-api-key"], "k");
  assert.ok(!seen.url.includes("k="), "key never goes in the URL");
  assert.equal(JSON.parse(seen.init.body).generationConfig.responseMimeType, "application/json");
});

test("errors become HttpErrors with a message the rep can read", async () => {
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "" }), { status: 503 });
  await assert.rejects(generatePitch(pitchFacts({ ...report, brand: null }), { apiKey: "k" }), { status: 400 });
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: reply({ error: { message: "quota" } }, 429), retryDelayMs: 0 }), { status: 502, message: /429: quota/ });
  const offline = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: offline }), { status: 502, message: /Couldn't reach Gemini/ });
});

test("one retry when Gemini is overloaded", async () => {
  let n = 0;
  const ok = { candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] };
  const flaky = async () => (++n === 1 ? reply({ error: { message: "busy" } }, 503)() : reply(ok)());
  assert.equal((await generatePitch(pitchFacts(report), { apiKey: "k", fetch: flaky, retryDelayMs: 0 })).summary, "Reels do best.");
  assert.equal(n, 2);
  const down = async () => (n++, reply({ error: { message: "busy" } }, 503)());
  n = 0;
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: down, retryDelayMs: 0 }), { status: 502, message: /503: busy/ });
  assert.equal(n, 2, "no more than one retry");
});

test("drafts that are empty, not JSON, or claim money are rejected", () => {
  assert.throws(() => parsePitch("not json"), { status: 502 });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, talkingPoints: [] })), { status: 502 });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, summary: "This campaign made money." })), { message: /money or sales/ });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, gap: "Big ROI from UGC" })), { message: /money or sales/ });
  assert.deepEqual(parsePitch(JSON.stringify({ ...good, talkingPoints: [" a ", "", 3] })).talkingPoints, ["a"]);
});
