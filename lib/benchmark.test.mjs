import { test } from "node:test";
import assert from "node:assert/strict";
import { engagementBenchmark } from "./benchmark.ts";

test("engagementBenchmark picks the right tier and computes vs-benchmark", () => {
  const nano = engagementBenchmark(5000, 0.05);
  assert.equal(nano.tier, "under 10k");
  assert.equal(nano.typical, 0.025);
  assert.equal(nano.vsBenchmark, 2); // 5% vs 2.5% typical
  assert.equal(engagementBenchmark(2_000_000).tier, "1M+");
  assert.equal(engagementBenchmark(50_000, null).vsBenchmark, null);
});
