// Businesses, saved outcomes, status pipeline and meeting minutes, through the real API dispatch + MongoDB.
// Run: npm test   (needs Node 24 and MongoDB at MONGODB_TEST_HOST, default mongodb://127.0.0.1:27017; the test database is dropped)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { analyzeAccount } from "./analyze.ts";
import { dispatch } from "./api.ts";
import { ActivityLog, AnalysisOutcome, BusinessStatusHistory, User } from "./models.ts";
import { connectDb } from "./mongo.ts";
import { hashPassword } from "./password.ts";
import { pitchFacts } from "./pitch.ts";
import { competitorInputs, getOutcomes, pipelineAnalytics, pipelineSummary, reportFromOutcomes, saveAnalysis, saveCompetitorIdeas, savePitch } from "./services.ts";

const URI = `${process.env.MONGODB_TEST_HOST ?? "mongodb://127.0.0.1:27017"}/sales_rep_pitch_test_business`;

async function call(cookie, method, path, body) {
  const res = await dispatch(
    new Request(`http://test.local${path}`, {
      method,
      headers: { cookie: cookie ?? "", "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
const ok = (r) => (assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.body)}`), r.body);

async function login(email, password) {
  const r = await call(null, "POST", "/api/auth/login", { email, password });
  return { cookie: ok(r) && r.cookie, id: r.body.id, actor: { id: r.body.id, name: r.body.name, email, role: r.body.role } };
}

/** A report shaped like lib/report.ts buildReport() output, from fake Instagram accounts. */
function fakeReport(followers) {
  const post = (caption, likes) => ({ caption, like_count: likes, comments_count: 1, timestamp: "2026-11-01T10:00:00Z", media_type: "IMAGE" });
  const brand = analyzeAccount({ username: "beanhouse", name: "Bean House", website: "https://bean.house", followers_count: followers, posts: [post("#coffee @latteart", 50), post("#coffee", 5)] });
  const rival = analyzeAccount({ username: "rivalbeans", followers_count: 900, posts: [post("#coffee @latteart #ad", 30)] });
  return {
    brand,
    competitors: [rival],
    failed: [{ ok: false, handle: "gonebeans", error: "Not found" }],
    creators: [{ handle: "latteart", mentionedBy: ["beanhouse", "rivalbeans"], mentions: 2, paid: 1, profile: null }],
    nicheTags: ["coffee"],
  };
}

let admin, a, b;

before(async () => {
  await connectDb(URI);
  await mongoose.connection.dropDatabase();
  await mongoose.connection.syncIndexes();
  await User.create({ name: "Admin", email: "admin@test.local", role: "super_admin", passwordHash: hashPassword("adminpass1") });
  admin = await login("admin@test.local", "adminpass1");
  for (const [name, email] of [["Alice", "a@test.local"], ["Bob", "b@test.local"]]) {
    ok(await call(admin.cookie, "POST", "/api/users", { name, email, password: "memberpass1" }));
  }
  a = await login("a@test.local", "memberpass1");
  b = await login("b@test.local", "memberpass1");
});

after(() => mongoose.disconnect());

test("member A can't list, open, or add minutes or status changes to member B's business (404)", async () => {
  const biz = ok(await call(b.cookie, "POST", "/api/businesses", { brand: "bobsdeli", name: "Bob's Deli" }));
  const meeting = ok(await call(b.cookie, "POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-11-02", summary: "Intro" }));

  assert.ok(!ok(await call(a.cookie, "GET", "/api/businesses?q=deli")).items.length);
  const attempts = [
    ["GET", `/api/businesses/${biz._id}`],
    ["GET", `/api/businesses/${biz._id}/outcomes`],
    ["PATCH", `/api/businesses/${biz._id}`, { name: "Mine now" }],
    ["POST", `/api/businesses/${biz._id}/status`, { status: "researching" }],
    ["POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-11-03", summary: "sneaky" }],
    ["POST", `/api/businesses/${biz._id}/brand-profile`, { products: "x" }],
    ["PATCH", `/api/meetings/${meeting._id}`, { summary: "rewritten" }],
    ["DELETE", `/api/meetings/${meeting._id}`],
    ["DELETE", `/api/businesses/${biz._id}`],
  ];
  const logs = await ActivityLog.countDocuments();
  for (const [method, path, body] of attempts) assert.equal((await call(a.cookie, method, path, body)).status, 404, `${method} ${path}`);
  assert.equal(await ActivityLog.countDocuments(), logs);
  const detail = ok(await call(b.cookie, "GET", `/api/businesses/${biz._id}`));
  assert.equal(detail.business.status, "new");
  assert.equal(detail.meetings.length, 1);
});

test("super admin sees every member's businesses, filters by member, and opens any detail view", async () => {
  const mine = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "alicebakes", website: "alicebakes.com" }));
  const all = ok(await call(admin.cookie, "GET", "/api/businesses"));
  assert.ok(all.items.some((x) => x.ownerId.email === "a@test.local") && all.items.some((x) => x.ownerId.email === "b@test.local"));
  const onlyA = ok(await call(admin.cookie, "GET", `/api/businesses?ownerId=${a.id}`));
  assert.ok(onlyA.items.length > 0 && onlyA.items.every((x) => x.ownerId.email === "a@test.local"));
  assert.equal(ok(await call(admin.cookie, "GET", `/api/businesses/${mine._id}`)).business.ownerId.email, "a@test.local");
  assert.equal(ok(await call(a.cookie, "GET", "/api/businesses?q=alicebakes.com")).items.length, 1, "search matches website");

  // Admin can add minutes on a member's business; it stays the member's.
  const m = ok(await call(admin.cookie, "POST", `/api/businesses/${mine._id}/meetings`, { meetingDate: "2026-11-05", summary: "Admin joined" }));
  assert.equal(m.ownerId, a.id);
  assert.equal(m.createdBy, admin.id);
});

test("re-running an analysis keeps the old version and shows the new one by default", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "beanhouse", competitors: "rivalbeans, gonebeans" }));
  assert.deepEqual(await saveAnalysis(a.actor, biz._id, fakeReport(1000)), { run: 1 });
  ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/brand-profile`, { products: "Beans, mugs", lookAndFeel: "Warm", readinessScore: 70 }));
  assert.deepEqual(await saveAnalysis(a.actor, biz._id, fakeReport(2000)), { run: 2 });

  const latest = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}/outcomes`));
  assert.equal(latest.run, 2);
  const ww = latest.analysis.find((o) => o.kind === "what_works");
  assert.equal(ww.data.analysis.followers, 2000);
  assert.equal(ww.version, 2);
  assert.deepEqual(ww.data.pastCollaborations.map((c) => c.handle), ["latteart"]);
  assert.ok(latest.analysis.some((o) => o.kind === "competitor" && o.subject === "rivalbeans" && o.data.analysis));
  assert.ok(latest.analysis.some((o) => o.kind === "competitor" && o.subject === "gonebeans" && o.data.error));
  assert.ok(latest.analysis.every((o) => o.generatedAt));
  // Manual brand-profile fields survive the re-run.
  assert.equal(latest.profile.version, 3);
  assert.equal(latest.profile.data.products, "Beans, mugs");
  assert.equal(latest.profile.data.readinessScore, 70);

  const old = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}/outcomes?run=1&profileVersion=1`));
  assert.equal(old.analysis.find((o) => o.kind === "what_works").data.analysis.followers, 1000);
  assert.equal(old.profile.data.products, "");
  assert.equal(await AnalysisOutcome.countDocuments({ businessId: biz._id, kind: "what_works" }), 2);

  const detail = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`));
  assert.deepEqual(detail.runs.map((r) => r.run), [2, 1]);
  assert.equal(detail.business.name, "Bean House", "name filled from Instagram");
  assert.equal((await ActivityLog.findOne({ action: "analysis.generated" }).sort({ _id: -1 }).lean()).userId.toString(), a.id);
});

test("talking points: saved per run as versions, one activity entry each, 404 for other members", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "beanhouse", competitors: "rivalbeans" }));
  await saveAnalysis(a.actor, biz._id, fakeReport(1000));
  // The facts Claude gets are rebuilt from the saved outcomes.
  const facts = pitchFacts(reportFromOutcomes((await getOutcomes(a.actor, biz._id)).analysis));
  assert.equal(facts.business.handle, "beanhouse");
  assert.equal(facts.competitors[0].handle, "rivalbeans");

  const pitch = { summary: "s", talkingPoints: ["p1"], gap: "", creatorAngle: "c", model: "fake" };
  await assert.rejects(savePitch(b.actor, biz._id, 1, pitch), { status: 404 });
  await assert.rejects(savePitch(a.actor, biz._id, 2, pitch), { status: 400 });
  const logs = await ActivityLog.countDocuments({ action: "pitch.generated" });
  assert.equal((await savePitch(a.actor, biz._id, 1, pitch)).version, 1);
  assert.equal((await savePitch(a.actor, biz._id, 1, { ...pitch, summary: "s2" })).version, 2);
  assert.equal(await ActivityLog.countDocuments({ action: "pitch.generated" }), logs + 2);

  const detail = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`));
  assert.equal(detail.pitch.data.summary, "s2");
  assert.equal(detail.pitch.run, 1);
  assert.equal(ok(await call(admin.cookie, "GET", `/api/businesses/${biz._id}`)).pitch.version, 2);
  assert.equal((await call(b.cookie, "GET", `/api/businesses/${biz._id}`)).status, 404);
});

test("competitor ideas: inputs and saves are owner-only, versioned, one activity entry each; confirming is a business update", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "beanhouse", competitors: "rivalbeans", niche: "specialty coffee" }));
  await saveAnalysis(a.actor, biz._id, fakeReport(1000));
  const input = await competitorInputs(a.actor, biz._id);
  assert.deepEqual([input.brand, input.niche, input.current, input.followers], ["beanhouse", "specialty coffee", ["rivalbeans"], 1000]);
  await assert.rejects(competitorInputs(b.actor, biz._id), { status: 404 });

  const ideas = { model: "fake", ideas: [{ handle: "brewlab", name: "Brew Lab", reason: "r", found: true, followers: 5, error: "" }, { handle: "madeup", name: "", reason: "r", found: false, followers: null, error: "Not found" }] };
  await assert.rejects(saveCompetitorIdeas(b.actor, biz._id, ideas), { status: 404 });
  const logs = await ActivityLog.countDocuments({ action: "competitors.suggested" });
  assert.equal((await saveCompetitorIdeas(a.actor, biz._id, ideas)).version, 1);
  assert.equal((await saveCompetitorIdeas(a.actor, biz._id, ideas)).version, 2);
  assert.equal(await ActivityLog.countDocuments({ action: "competitors.suggested" }), logs + 2);
  const detail = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`));
  assert.equal(detail.competitorIdeas.version, 2);
  assert.equal(detail.competitorIdeas.data.ideas[0].handle, "brewlab");
  // Ideas never change the business by themselves.
  assert.deepEqual(detail.business.competitors, ["rivalbeans"]);

  // The rep confirms by saving a list (form checkboxes arrive as an array, the hidden "" included).
  ok(await call(a.cookie, "PATCH", `/api/businesses/${biz._id}`, { competitors: ["", "rivalbeans", "brewlab"] }));
  assert.deepEqual(ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`)).business.competitors, ["rivalbeans", "brewlab"]);
});

test("leads need a signed-in user", async () => {
  assert.equal((await call(null, "GET", "/api/leads")).status, 401);
});

test("status change writes history; Lost and On Hold need a note", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "statusco" }));
  const logs = await ActivityLog.countDocuments();
  ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/status`, { status: "researching" }));
  assert.equal(await ActivityLog.countDocuments(), logs + 1);
  assert.equal((await call(a.cookie, "POST", `/api/businesses/${biz._id}/status`, { status: "lost" })).status, 400);
  assert.equal((await call(a.cookie, "POST", `/api/businesses/${biz._id}/status`, { status: "on_hold", note: "  " })).status, 400);
  assert.equal((await call(a.cookie, "POST", `/api/businesses/${biz._id}/status`, { status: "dancing" })).status, 400);
  ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/status`, { status: "lost", note: "Budget cut" }));

  const history = await BusinessStatusHistory.find({ businessId: biz._id }).sort({ _id: 1 }).lean();
  assert.deepEqual(
    history.map((h) => [h.fromStatus, h.toStatus, h.note, String(h.changedBy)]),
    [
      [null, "new", "", a.id],
      ["new", "researching", "", a.id],
      ["researching", "lost", "Budget cut", a.id],
    ],
  );
  assert.ok(ok(await call(a.cookie, "GET", "/api/businesses?status=lost")).items.some((x) => x._id === biz._id));
  const last = await ActivityLog.findOne().sort({ _id: -1 }).lean();
  assert.equal(last.action, "business.status_changed");
  assert.deepEqual(last.after, { status: "lost", note: "Budget cut" });
});

test("meeting minutes: add, edit and delete are logged, edits keep history, deleted stay visible to the super admin", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "minutesco" }));
  const once = async (action, method, path, body) => {
    const n = await ActivityLog.countDocuments();
    const r = ok(await call(a.cookie, method, path, body));
    assert.equal(await ActivityLog.countDocuments(), n + 1, action);
    const last = await ActivityLog.findOne().sort({ _id: -1 }).lean();
    assert.equal(last.action, action);
    assert.equal(String(last.userId), a.id);
    return r;
  };
  const m = await once("meeting.created", "POST", `/api/businesses/${biz._id}/meetings`, {
    meetingDate: "2026-11-10",
    attendees: "Alice, Owner Olga",
    summary: "## Intro\nThey like reels.",
    decisions: "Pilot with 3 creators",
    actionItems: "Send deck @alice due:2026-11-15\n[x] Share rate card",
    nextFollowUpDate: "2026-11-20",
  });
  assert.deepEqual(m.attendees, ["Alice", "Owner Olga"]);
  assert.equal(m.actionItems.length, 2);
  assert.equal(m.actionItems[1].done, true);

  await once("meeting.updated", "PATCH", `/api/meetings/${m._id}`, { summary: "## Intro\nThey love reels.", decisions: "Pilot with 3 creators" });
  assert.equal((await call(a.cookie, "PATCH", `/api/meetings/${m._id}`, { decisions: "Pilot with 3 creators" })).status, 400, "no-op edit rejected");
  const detail = ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`));
  const edits = detail.meetings[0].edits;
  assert.equal(edits.length, 1);
  assert.deepEqual(Object.keys(edits[0].changes), ["summary"], "only changed fields are recorded");
  assert.equal(edits[0].editedBy.name, "Alice");

  await once("meeting.deleted", "DELETE", `/api/meetings/${m._id}`);
  assert.equal(ok(await call(a.cookie, "GET", `/api/businesses/${biz._id}`)).meetings.length, 0, "member no longer sees it");
  const adminView = ok(await call(admin.cookie, "GET", `/api/businesses/${biz._id}`));
  assert.ok(adminView.meetings.some((x) => x._id === m._id && x.deletedAt), "super admin still sees it");
  assert.equal((await call(a.cookie, "PATCH", `/api/meetings/${m._id}`, { summary: "x" })).status, 404);
});

test("the list's next follow-up date is the latest meeting's nextFollowUpDate", async () => {
  const biz = ok(await call(a.cookie, "POST", "/api/businesses", { brand: "followupco" }));
  const row = async () => ok(await call(a.cookie, "GET", "/api/businesses?q=followupco")).items[0];
  const iso = (d) => (d ? d.slice(0, 10) : null);

  const early = ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-11-01", nextFollowUpDate: "2026-11-10" }));
  const late = ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-11-20", nextFollowUpDate: "2026-12-05" }));
  // Added after, but an older meeting: must not win.
  ok(await call(a.cookie, "POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-10-01", nextFollowUpDate: "2026-10-05" }));
  let r = await row();
  assert.equal(iso(r.nextFollowUpDate), "2026-12-05");
  assert.equal(r.meetingCount, 3);

  ok(await call(a.cookie, "PATCH", `/api/meetings/${late._id}`, { nextFollowUpDate: "2026-12-09" }));
  assert.equal(iso((await row()).nextFollowUpDate), "2026-12-09");

  ok(await call(a.cookie, "DELETE", `/api/meetings/${late._id}`));
  r = await row();
  assert.equal(iso(r.nextFollowUpDate), "2026-11-10");
  assert.equal(r.meetingCount, 2);

  ok(await call(a.cookie, "PATCH", `/api/meetings/${early._id}`, { nextFollowUpDate: "" }));
  assert.equal((await row()).nextFollowUpDate, null);
});

test("dashboard counts businesses per status and per member", async () => {
  const dash = ok(await call(admin.cookie, "GET", "/api/dashboard"));
  const alice = dash.rows.find((r) => r.user.email === "a@test.local");
  assert.equal(alice.businesses, Object.values(alice.byStatus).reduce((t, n) => t + n, 0));
  assert.equal(alice.byStatus.lost, 1);
  assert.equal(dash.totals.lost, 1);
  assert.equal((await call(a.cookie, "GET", "/api/dashboard")).status, 403);

  const none = ok(await call(admin.cookie, "GET", "/api/dashboard?to=2000-01-01"));
  assert.equal(none.rows.reduce((t, r) => t + r.businesses + r.proposalsSent + r.creatorsConfirmed, 0), 0, "nothing added before 2000");
  const all = ok(await call(admin.cookie, "GET", "/api/dashboard?from=2000-01-01"));
  assert.equal(all.rows.find((r) => r.user.email === "a@test.local").businesses, alice.businesses);
});

test("runs saved before paid-post detection still load (paidPosts defaults to [])", () => {
  const old = { username: "oldbrand", formats: [] }; // no paidPosts field
  const r = reportFromOutcomes([
    { kind: "what_works", data: { analysis: old } },
    { kind: "competitor", data: { analysis: { username: "rival" } } },
  ]);
  assert.deepEqual(r.brand.paidPosts, []);
  assert.deepEqual(r.competitors[0].paidPosts, []);
  assert.equal(reportFromOutcomes([]).brand, null);
});

test("pipeline filters: active leads, follow-ups by due date; summary counts only the member's leads", async () => {
  const c = await login("a@test.local", "memberpass1");
  const biz = ok(await call(c.cookie, "POST", "/api/businesses", { brand: "followme" }));
  ok(await call(c.cookie, "POST", `/api/businesses/${biz._id}/meetings`, { meetingDate: "2026-11-01", nextFollowUpDate: "2026-11-20" }));
  const list = async (q) => ok(await call(c.cookie, "GET", `/api/businesses?${q}`)).items.map((x) => x.brand);
  const now = "now=2026-11-20T15:00:00Z";
  assert.ok((await list(`followUp=today&${now}`)).includes("followme"));
  assert.ok(!(await list(`followUp=overdue&${now}`)).includes("followme"));
  assert.ok((await list("followUp=overdue&now=2026-11-21T00:00:00Z")).includes("followme"));
  assert.ok((await list(`followUp=upcoming&now=2026-11-19T23:00:00Z`)).includes("followme"));
  assert.ok(!(await list("followUp=none")).includes("followme"));
  assert.equal((await call(c.cookie, "GET", "/api/businesses?followUp=someday")).status, 400);

  const active = await list("status=active");
  const all = ok(await call(c.cookie, "GET", "/api/businesses")).items;
  assert.deepEqual(active.sort(), all.filter((x) => !["won", "lost", "on_hold"].includes(x.status)).map((x) => x.brand).sort());

  const sum = await pipelineSummary(c.actor);
  assert.equal(sum.total, all.length);
  assert.equal(sum.active, active.length);
  assert.ok(sum.due >= 1, "follow-up dated 2026-11-20 is due");
});

test("analytics by month counts each live business once per stage, matching the by-stage numbers", async () => {
  const c = await login("b@test.local", "memberpass1");
  const back = ok(await call(c.cookie, "POST", "/api/businesses", { brand: "backandforth" }));
  for (const status of ["researching", "new", "researching"]) ok(await call(c.cookie, "POST", `/api/businesses/${back._id}/status`, { status }));
  const gone = ok(await call(c.cookie, "POST", "/api/businesses", { brand: "deletedone" }));
  ok(await call(c.cookie, "DELETE", `/api/businesses/${gone._id}`));
  const a = await pipelineAnalytics(c.actor);
  const total = (st) => a.enteredByMonth.reduce((t, m) => t + (m.counts[st] ?? 0), 0);
  assert.equal(total("new"), a.total, "every live business entered New once; the deleted one is left out");
  assert.ok(total("researching") <= a.total);
});
