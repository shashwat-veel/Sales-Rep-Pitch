import { test } from "node:test";
import assert from "node:assert/strict";
import { formatActionItems, parseActionItems } from "./pipeline.ts";

test("parseActionItems reads done flag, assignee and due date, and round-trips", () => {
  const items = parseActionItems("[x] Send deck @sam due:2026-12-20\n  \nBook studio\n[ ] Call back @lee");
  assert.deepEqual(items, [
    { text: "Send deck", assignee: "sam", dueDate: new Date("2026-12-20"), done: true },
    { text: "Book studio", assignee: "", dueDate: null, done: false },
    { text: "Call back", assignee: "lee", dueDate: null, done: false },
  ]);
  assert.deepEqual(parseActionItems(formatActionItems(items)), items);
});
