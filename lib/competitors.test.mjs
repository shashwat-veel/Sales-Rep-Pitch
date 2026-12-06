import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIdeas, suggestCompetitors } from "./competitors.ts";

// A minimal Anthropic Messages response whose single text block is the model's JSON.
const reply = (obj) =>
  new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "m",
      content: [{ type: "text", text: JSON.stringify(obj) }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
const input = { brand: "glowco", name: "GlowCo", niche: "clean skincare", keywords: ["serum"], products: "Serums", audience: "", biography: "Clean serums", followers: 12000, current: ["dewlab"] };

test("parseIdeas cleans handles and drops the business, current competitors, duplicates and junk", () => {
  const ideas = parseIdeas(
    JSON.stringify({
      competitors: [
        { handle: "@PureBarrier", name: "Pure Barrier", reason: "Same serums" },
        { handle: "https://www.instagram.com/skinpantry/", name: "Skin Pantry", reason: "Same audience" },
        { handle: "glowco", name: "Self", reason: "" },
        { handle: "dewlab", name: "Current", reason: "" },
        { handle: "purebarrier", name: "Dup", reason: "" },
        { handle: "not a handle!", name: "Bad", reason: "" },
      ],
    }),
    ["glowco", "dewlab"],
  );
  assert.deepEqual(ideas.map((i) => i.handle), ["purebarrier", "skinpantry"]);
  assert.throws(() => parseIdeas("not json", []), /isn't JSON/);
  assert.throws(() => parseIdeas(JSON.stringify({ competitors: [{ handle: "glowco" }] }), ["glowco"]), /didn't suggest any new/);
});

test("suggestCompetitors sends the key in a header and the business JSON, and checks every idea on Instagram", async () => {
  let sent;
  const f = async (url, init) => {
    sent = { url, key: init.headers.get("authorization"), body: JSON.parse(init.body) };
    return reply({ competitors: [{ handle: "purebarrier", name: "", reason: "Same serums" }, { handle: "fakebrand123", name: "Fake", reason: "?" }] });
  };
  const lookup = async (h) => (h === "purebarrier" ? { ok: true, name: "Pure Barrier", followers: 24000 } : { ok: false, error: "Account not found" });
  const r = await suggestCompetitors(input, lookup, { apiKey: "k", fetch: f, model: "m" });
  assert.equal(r.model, "m");
  assert.equal(sent.key, "Bearer k");
  assert.match(sent.url, /\/v1\/messages$/);
  assert.equal(JSON.parse(sent.body.messages[0].content).niche, "clean skincare");
  assert.equal(sent.body.output_config.format.type, "json_schema");
  assert.deepEqual(r.ideas, [
    { handle: "purebarrier", name: "Pure Barrier", reason: "Same serums", found: true, followers: 24000, error: "" },
    { handle: "fakebrand123", name: "Fake", reason: "?", found: false, followers: null, error: "Account not found" },
  ]);
});

test("missing API key is a 503 before any call", async () => {
  await assert.rejects(
    suggestCompetitors(input, async () => assert.fail(), { apiKey: "", fetch: async () => assert.fail("no call") }),
    (e) => e.status === 503 && /ANTHROPIC_API_KEY/.test(e.message),
  );
});
