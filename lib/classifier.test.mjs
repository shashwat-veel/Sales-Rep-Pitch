import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClassification } from "./classifier.ts";

test("parseClassification lowercases, validates collab, pads to n", () => {
  const t = parseClassification(JSON.stringify({ posts: [
    { theme: "Tutorial", product: "Beans", collab: "Creator" },
    { theme: "Promotion", product: "", collab: "weird" },
  ] }), 3);
  assert.equal(t.length, 3);
  assert.deepEqual(t[0], { theme: "tutorial", product: "beans", collab: "creator" });
  assert.equal(t[1].collab, "none"); // invalid value falls back
  assert.deepEqual(t[2], { theme: "", product: "", collab: "none" }); // padded
});

test("parseClassification survives bad JSON", () => {
  assert.deepEqual(parseClassification("nope", 2), [{ theme: "", product: "", collab: "none" }, { theme: "", product: "", collab: "none" }]);
});
