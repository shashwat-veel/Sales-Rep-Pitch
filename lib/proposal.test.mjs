import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScript } from "./proposal.ts";

test("parseScript returns the script text", () => {
  assert.equal(parseScript(JSON.stringify({ script: "  Opening: Hi there  " })), "Opening: Hi there");
});

test("parseScript rejects empty and money-claim drafts", () => {
  assert.throws(() => parseScript(JSON.stringify({ script: "" })), /empty/);
  assert.throws(() => parseScript(JSON.stringify({ script: "This campaign made money for you" })), /money or sales/);
  assert.throws(() => parseScript("not json"), /isn't JSON/);
});
