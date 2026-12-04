// API-level RBAC tests: real route dispatch + real MongoDB (a throwaway database, dropped first).
// Run: npm test   (needs Node 24 and MongoDB at MONGODB_TEST_HOST, default mongodb://127.0.0.1:27017; the test database is dropped)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { dispatch } from "./api.ts";
import { ActivityLog, User } from "./models.ts";
import { connectDb } from "./mongo.ts";
import { hashPassword } from "./password.ts";
import { saveAnalysis } from "./services.ts";

const URI = `${process.env.MONGODB_TEST_HOST ?? "mongodb://127.0.0.1:27017"}/sales_rep_pitch_test_rbac`;

async function call(cookie, method, path, body) {
  const res = await dispatch(
    new Request(`http://test.local${path}`, {
      method,
      headers: { cookie: cookie ?? "", "content-type": "application/json", "user-agent": "rbac-test" },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
}

async function login(email, password) {
  const r = await call(null, "POST", "/api/auth/login", { email, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { cookie: r.cookie, id: r.body.id };
}

let admin, a, b;

before(async () => {
  await connectDb(URI);
  await mongoose.connection.dropDatabase();
  await mongoose.connection.syncIndexes();
  await User.create({ name: "Admin", email: "admin@test.local", role: "super_admin", passwordHash: hashPassword("adminpass1") });
  admin = await login("admin@test.local", "adminpass1");
  for (const [name, email] of [["Alice", "a@test.local"], ["Bob", "b@test.local"]]) {
    const r = await call(admin.cookie, "POST", "/api/users", { name, email, password: "memberpass1" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  a = await login("a@test.local", "memberpass1");
  b = await login("b@test.local", "memberpass1");
});

after(() => mongoose.disconnect());

test("member A cannot list, read, edit or delete member B's data (404, nothing logged)", async () => {
  const p = (await call(b.cookie, "POST", "/api/businesses", { brand: "bobsbakery", competitors: "rival1" })).body;
  const cr = (await call(b.cookie, "POST", `/api/businesses/${p._id}/creators`, { handle: "creator1" })).body;
  const pr = (await call(b.cookie, "POST", `/api/businesses/${p._id}/proposals`, { title: "Q1", creatorRequestIds: [cr._id] })).body;
  const out = (await call(b.cookie, "POST", `/api/creators/${cr._id}/outreach`, { channel: "email" })).body;

  const list = await call(a.cookie, "GET", "/api/businesses");
  assert.equal(list.status, 200);
  assert.ok(!list.body.items.some((x) => x._id === p._id), "B's prospect must not be listed for A");

  const logsBefore = await ActivityLog.countDocuments();
  const attempts = [
    ["GET", `/api/businesses/${p._id}`],
    ["PATCH", `/api/businesses/${p._id}`, { notes: "won them over" }],
    ["DELETE", `/api/businesses/${p._id}`],
    ["POST", `/api/businesses/${p._id}/creators`, { handle: "sneaky" }],
    ["POST", `/api/businesses/${p._id}/submit`],
    ["POST", `/api/businesses/${p._id}/proposals`, { title: "steal" }],
    ["PATCH", `/api/creators/${cr._id}`, { status: "confirmed" }],
    ["DELETE", `/api/creators/${cr._id}`],
    ["POST", `/api/creators/${cr._id}/outreach`, { channel: "email" }],
    ["DELETE", `/api/outreach/${out._id}`],
    ["PATCH", `/api/proposals/${pr._id}`, { title: "x" }],
    ["POST", `/api/proposals/${pr._id}/send`],
    ["DELETE", `/api/proposals/${pr._id}`],
    ["GET", `/api/businesses/not-an-id`],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await call(a.cookie, method, path, body)).status, 404, `${method} ${path}`);
  }
  assert.equal(await ActivityLog.countDocuments(), logsBefore, "failed attempts write no activity");

  const mine = await call(b.cookie, "GET", `/api/businesses/${p._id}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.business.status, "new");
  assert.equal(mine.body.creators[0].status, "requested");
  assert.equal(mine.body.proposals[0].title, "Q1");
  assert.equal(mine.body.outreach.length, 1);
});

test("a proposal cannot include another member's creators", async () => {
  const bp = (await call(b.cookie, "POST", "/api/businesses", { brand: "bobsgym" })).body;
  const bc = (await call(b.cookie, "POST", `/api/businesses/${bp._id}/creators`, { handle: "gymcreator" })).body;
  const ap = (await call(a.cookie, "POST", "/api/businesses", { brand: "alicecafe" })).body;
  const prop = await call(a.cookie, "POST", `/api/businesses/${ap._id}/proposals`, { title: "mix", creatorRequestIds: [bc._id] });
  assert.equal(prop.status, 200);
  assert.deepEqual(prop.body.creatorRequestIds, []);
});

test("super admin sees both members' data and the full activity log", async () => {
  await call(a.cookie, "POST", "/api/businesses", { brand: "alicesalon" });
  const all = await call(admin.cookie, "GET", "/api/businesses");
  assert.equal(all.status, 200);
  const owners = new Set(all.body.items.map((p) => p.ownerId.email));
  assert.ok(owners.has("a@test.local") && owners.has("b@test.local"));

  const bobs = all.body.items.find((p) => p.brand === "bobsbakery");
  assert.equal((await call(admin.cookie, "GET", `/api/businesses/${bobs._id}`)).status, 200);

  const act = await call(admin.cookie, "GET", "/api/activity");
  assert.equal(act.status, 200);
  const actors = new Set(act.body.items.map((i) => i.userId.email));
  assert.ok(actors.has("a@test.local") && actors.has("b@test.local") && actors.has("admin@test.local"));
  assert.equal(act.body.total, await ActivityLog.countDocuments());

  const onlyA = await call(admin.cookie, "GET", `/api/activity?userId=${a.id}&action=business.`);
  assert.ok(onlyA.body.items.length > 0);
  assert.ok(onlyA.body.items.every((i) => i.userId.email === "a@test.local" && i.action.startsWith("business.")));

  const dash = await call(admin.cookie, "GET", "/api/dashboard");
  assert.equal(dash.body.rows.find((r) => r.user.email === "a@test.local").businesses, 2); // alicecafe, alicesalon
});

test("every mutating endpoint writes exactly one activity entry with the right user and action", async () => {
  async function once(cookie, userId, action, method, path, body) {
    const n = await ActivityLog.countDocuments();
    const r = await call(cookie, method, path, body);
    assert.ok(r.status < 300, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
    assert.equal(await ActivityLog.countDocuments(), n + 1, `${method} ${path} should log once`);
    const last = await ActivityLog.findOne().sort({ _id: -1 }).lean();
    assert.equal(String(last.userId), userId, `${method} ${path} user`);
    assert.equal(last.action, action, `${method} ${path} action`);
    assert.equal(last.userAgent, "rbac-test");
    return r;
  }

  const session = (await once(null, a.id, "auth.login", "POST", "/api/auth/login", { email: "a@test.local", password: "memberpass1" })).cookie;
  const p = (await once(session, a.id, "business.created", "POST", "/api/businesses", { brand: "logtest", competitors: "x1, x2" })).body;
  await once(session, a.id, "business.updated", "PATCH", `/api/businesses/${p._id}`, { notes: "won them over" });
  await once(session, a.id, "business.status_changed", "POST", `/api/businesses/${p._id}/status`, { status: "on_hold", note: "Waiting on budget" });
  await once(session, a.id, "brand_profile.updated", "POST", `/api/businesses/${p._id}/brand-profile`, { products: "Shoes", readinessScore: 40 });
  const m = (await once(session, a.id, "meeting.created", "POST", `/api/businesses/${p._id}/meetings`, { meetingDate: "2026-12-01", summary: "Kickoff" })).body;
  await once(session, a.id, "meeting.updated", "PATCH", `/api/meetings/${m._id}`, { summary: "Kickoff call" });
  await once(session, a.id, "meeting.deleted", "DELETE", `/api/meetings/${m._id}`);
  const c = (await once(session, a.id, "creator.shortlisted", "POST", `/api/businesses/${p._id}/creators`, { handle: "@somecreator" })).body;
  await once(session, a.id, "creator.submitted", "POST", `/api/businesses/${p._id}/submit`);
  await once(session, a.id, "creator.status_changed", "PATCH", `/api/creators/${c._id}`, { status: "contacted" });
  const o = (await once(session, a.id, "outreach.sent", "POST", `/api/creators/${c._id}/outreach`, { channel: "instagram_dm", note: "hi" })).body;
  await once(session, a.id, "outreach.deleted", "DELETE", `/api/outreach/${o._id}`);
  const pr = (await once(session, a.id, "proposal.created", "POST", `/api/businesses/${p._id}/proposals`, { title: "Draft", creatorRequestIds: [c._id] })).body;
  await once(session, a.id, "proposal.updated", "PATCH", `/api/proposals/${pr._id}`, { title: "Final" });
  await once(session, a.id, "proposal.sent", "POST", `/api/proposals/${pr._id}/send`);
  await once(session, a.id, "proposal.deleted", "DELETE", `/api/proposals/${pr._id}`);
  await once(session, a.id, "creator.removed", "DELETE", `/api/creators/${c._id}`);
  await once(session, a.id, "business.deleted", "DELETE", `/api/businesses/${p._id}`);
  await once(session, a.id, "auth.logout", "POST", "/api/auth/logout");
  assert.equal((await call(session, "GET", "/api/businesses")).status, 401, "logged-out session is dead");

  const u = (await once(admin.cookie, admin.id, "user.created", "POST", "/api/users", { name: "Cara", email: "c@test.local", password: "memberpass1" })).body;
  await once(admin.cookie, admin.id, "user.updated", "PATCH", `/api/users/${u.id}`, { name: "Cara B" });
  await once(admin.cookie, admin.id, "user.password_reset", "PATCH", `/api/users/${u.id}`, { password: "newpass123" });
  await once(admin.cookie, admin.id, "user.disabled", "PATCH", `/api/users/${u.id}`, { status: "disabled" });
  await once(admin.cookie, admin.id, "user.enabled", "PATCH", `/api/users/${u.id}`, { status: "active" });

  // Analyses are saved by the page after the Instagram analysis runs (no HTTP endpoint).
  const p2 = (await call(a.cookie, "POST", "/api/businesses", { brand: "reporttest" })).body;
  const actorA = { id: a.id, name: "Alice", email: "a@test.local", role: "member" };
  const n = await ActivityLog.countDocuments();
  await saveAnalysis(actorA, p2._id, { brand: null, competitors: [], failed: [], creators: [], nicheTags: [] });
  assert.equal(await ActivityLog.countDocuments(), n + 1);
  assert.equal((await ActivityLog.findOne().sort({ _id: -1 }).lean()).action, "analysis.generated");
});

test("members get 403 from admin endpoints; signed-out requests get 401", async () => {
  const attempts = [
    ["GET", "/api/users"],
    ["POST", "/api/users", { name: "Evil", email: "evil@test.local", password: "evilpass123", role: "super_admin" }],
    ["PATCH", `/api/users/${a.id}`, { role: "super_admin" }],
    ["PATCH", `/api/users/${b.id}`, { status: "disabled" }],
    ["GET", `/api/users/${b.id}/overview`],
    ["GET", "/api/activity"],
    ["GET", "/api/dashboard"],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await call(a.cookie, method, path, body)).status, 403, `${method} ${path}`);
  }
  assert.equal((await User.findById(a.id)).role, "member");
  assert.equal(await User.exists({ email: "evil@test.local" }), null);
  assert.equal((await call(null, "GET", "/api/businesses")).status, 401);
  assert.equal((await call("session=forged", "GET", "/api/businesses")).status, 401);
});

test("the last active super admin cannot be disabled or demoted", async () => {
  assert.equal((await call(admin.cookie, "PATCH", `/api/users/${admin.id}`, { status: "disabled" })).status, 409);
  assert.equal((await call(admin.cookie, "PATCH", `/api/users/${admin.id}`, { role: "member" })).status, 409);
  const me = await User.findById(admin.id);
  assert.equal(me.role, "super_admin");
  assert.equal(me.status, "active");

  // With a second active super admin, demoting one is allowed.
  const second = (await call(admin.cookie, "POST", "/api/users", { name: "Admin 2", email: "admin2@test.local", password: "adminpass2", role: "super_admin" })).body;
  assert.equal((await call(admin.cookie, "PATCH", `/api/users/${second.id}`, { role: "member" })).status, 200);
  assert.equal((await call(admin.cookie, "PATCH", `/api/users/${admin.id}`, { role: "member" })).status, 409);
});

test("soft-deleted records are hidden from the member but stay in the super admin's history", async () => {
  const p = (await call(a.cookie, "POST", "/api/businesses", { brand: "oldrequest" })).body;
  assert.equal((await call(a.cookie, "DELETE", `/api/businesses/${p._id}`)).status, 200);

  assert.ok(!(await call(a.cookie, "GET", "/api/businesses")).body.items.some((x) => x._id === p._id));
  assert.equal((await call(a.cookie, "GET", `/api/businesses/${p._id}`)).status, 404);

  const all = await call(admin.cookie, "GET", "/api/businesses");
  const seen = all.body.items.find((x) => x._id === p._id);
  assert.ok(seen && seen.deletedAt, "admin list includes the deleted prospect");
  assert.ok((await call(admin.cookie, "GET", "/api/businesses?status=deleted")).body.items.some((x) => x._id === p._id));
  assert.equal((await call(admin.cookie, "GET", `/api/businesses/${p._id}`)).status, 200);

  const overview = await call(admin.cookie, "GET", `/api/users/${a.id}/overview`);
  assert.ok(overview.body.businesses.some((x) => x._id === p._id && x.deletedAt));
  assert.ok(overview.body.activity.some((x) => x.action === "business.deleted" && x.entityId === p._id));
});

test("activity_logs rejects updates and deletes", async () => {
  await assert.rejects(ActivityLog.updateOne({}, { action: "x" }), /append-only/);
  await assert.rejects(ActivityLog.deleteMany({}), /append-only/);
});
