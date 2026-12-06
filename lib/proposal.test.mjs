import { test } from "node:test";
import assert from "node:assert/strict";
import { enhanceScript, parseScript } from "./proposal.ts";

const reply = (obj) => async () =>
  new Response(
    JSON.stringify({ id: "m", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: JSON.stringify(obj) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
const facts = { business: { handle: "beanhouse" }, competitors: [], competitorsNotFound: [], creatorsTagged: [] };

test("enhanceScript sends the rep's script + facts and returns the revised script", async () => {
  let body;
  const fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return reply({ script: "Opening: Hi — your Reels get 2.6x your usual engagement." })();
  };
  const r = await enhanceScript(facts, null, "  Opening: Hi there  ", { apiKey: "k", model: "m", fetch });
  assert.equal(r.model, "m");
  assert.match(r.script, /2\.6x your usual/);
  const sent = JSON.parse(body.messages[0].content);
  assert.equal(sent.existingScript, "Opening: Hi there"); // trimmed, passed through
  assert.equal(sent.business.handle, "beanhouse");
});

test("enhanceScript rejects an empty script and a run with no business, before any call", async () => {
  await assert.rejects(enhanceScript(facts, null, "   ", { apiKey: "k", fetch: async () => assert.fail("no call") }), { status: 400 });
  await assert.rejects(enhanceScript({ ...facts, business: null }, null, "hi", { apiKey: "k", fetch: async () => assert.fail("no call") }), { status: 400 });
});

test("parseScript returns the script text", () => {
  assert.equal(parseScript(JSON.stringify({ script: "  Opening: Hi there  " })), "Opening: Hi there");
});

test("parseScript rejects empty and money-claim drafts", () => {
  assert.throws(() => parseScript(JSON.stringify({ script: "" })), /empty/);
  assert.throws(() => parseScript(JSON.stringify({ script: "This campaign made money for you" })), /money or sales/);
  assert.throws(() => parseScript("not json"), /isn't JSON/);
});
