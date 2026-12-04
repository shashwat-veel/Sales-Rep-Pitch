import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "./password.ts";

test("verifyPassword accepts the right password and rejects others", () => {
  const stored = hashPassword("correct horse");
  assert.equal(verifyPassword("correct horse", stored), true);
  assert.equal(verifyPassword("wrong horse", stored), false);
  assert.notEqual(hashPassword("correct horse"), stored, "salt makes each hash unique");
  assert.equal(verifyPassword("anything", "garbage"), false);
});
