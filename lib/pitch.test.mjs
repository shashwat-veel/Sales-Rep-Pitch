// Claude talking points: facts sent, request shape, and output checks. No network: the SDK's fetch is faked.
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

// A Claude Messages response (text block = the model's JSON), or an API error at `status`.
const ok = (obj) => async () =>
  new Response(
    JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: JSON.stringify(obj) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
const err = (status, message) => async () =>
  new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message } }), { status, headers: { "content-type": "application/json" } });

test("facts carry only rounded numbers from the report", () => {
  const f = pitchFacts(report);
  assert.equal(f.business.handle, "beanhouse");
  assert.equal(f.business.engagementRatePercent, 3.67);
  assert.ok(f.business.formats.every((x) => typeof x.timesUsual === "number"));
  assert.deepEqual(f.competitorsNotFound, ["gonebeans"]);
  assert.deepEqual(f.creatorsTagged[0], { handle: "latteart", taggedBy: ["rivalbeans"], followers: null, paidPartnershipTags: 0 });
});

test("generatePitch sends the key in a header with a JSON-schema output format, and parses the reply", async () => {
  let seen;
  const fetch = async (url, init) => {
    seen = { url, key: init.headers.get("authorization"), body: JSON.parse(init.body) };
    return ok(good)();
  };
  const p = await generatePitch(pitchFacts(report), { apiKey: "k", model: "m1", fetch });
  assert.equal(p.summary, "Reels do best.");
  assert.equal(p.model, "m1");
  assert.match(seen.url, /\/v1\/messages$/);
  assert.equal(seen.key, "Bearer k");
  assert.equal(seen.body.model, "m1");
  assert.equal(seen.body.output_config.format.type, "json_schema");
  assert.equal(JSON.parse(seen.body.messages[0].content).business.handle, "beanhouse");
});

test("errors become HttpErrors a rep can read", async () => {
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "" }), { status: 503 });
  await assert.rejects(generatePitch(pitchFacts({ ...report, brand: null }), { apiKey: "k" }), { status: 400 });
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: err(429, "quota"), retryDelayMs: 0 }), { status: 502, message: /429/ });
  const offline = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: offline }), { status: 502, message: /Couldn't reach Claude/ });
});

test("one retry when Claude is overloaded", async () => {
  let n = 0;
  const flaky = async () => (++n === 1 ? err(503, "busy")() : ok(good)());
  assert.equal((await generatePitch(pitchFacts(report), { apiKey: "k", fetch: flaky, retryDelayMs: 0 })).summary, "Reels do best.");
  assert.equal(n, 2);
  n = 0;
  const down = async () => (n++, err(503, "busy")());
  await assert.rejects(generatePitch(pitchFacts(report), { apiKey: "k", fetch: down, retryDelayMs: 0 }), { status: 502, message: /503/ });
  assert.equal(n, 2, "no more than one retry");
});

test("drafts that are empty, not JSON, or claim money are rejected", () => {
  assert.throws(() => parsePitch("not json"), { status: 502 });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, talkingPoints: [] })), { status: 502 });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, summary: "This campaign made money." })), { message: /money or sales/ });
  assert.throws(() => parsePitch(JSON.stringify({ ...good, gap: "Big ROI from UGC" })), { message: /money or sales/ });
  assert.deepEqual(parsePitch(JSON.stringify({ ...good, talkingPoints: [" a ", "", 3] })).talkingPoints, ["a"]);
});
