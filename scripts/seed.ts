// Seed: the super admin from SUPER_ADMIN_* env, plus (outside production) 2 demo members with sample businesses.
// Run: npm run seed   (Node 24; reads .env.local). Safe to re-run: existing users and their data are left alone.
import mongoose from "mongoose";
import { analyzeAccount } from "../lib/analyze.ts";
import { Business, User } from "../lib/models.ts";
import { connectDb } from "../lib/mongo.ts";
import { hashPassword } from "../lib/password.ts";
import type { Actor } from "../lib/rbac.ts";
import * as s from "../lib/services.ts";

const DEMO_PASSWORD = "demo-pass-123";

async function ensureUser(name: string, email: string, password: string, role: "super_admin" | "member"): Promise<Actor> {
  const found = await User.findOne({ email: email.toLowerCase() });
  const u = found ?? (await User.create({ name, email, role, passwordHash: hashPassword(password) }));
  console.log(`${found ? "exists " : "created"}  ${role.padEnd(11)} ${u.email}`);
  return { id: String(u._id), name: u.name, email: u.email, role: u.role, userAgent: "seed script" };
}

/** A report shaped like buildReport() output, from made-up accounts (no Instagram calls). */
function demoReport(brand: string, competitors: string[], creators: string[], followers: number) {
  const post = (caption: string, likes: number, type = "IMAGE") => ({ caption, like_count: likes, comments_count: Math.round(likes / 20), timestamp: "2026-11-15T10:00:00Z", media_type: type });
  const account = (username: string, f: number) =>
    analyzeAccount({
      username,
      name: username.replace(/_/g, " "),
      website: `https://${username}.example`,
      biography: `Demo account for ${username}`,
      followers_count: f,
      posts: creators.flatMap((c, i) => [post(`New drop with @${c} #local #handmade`, 400 + i * 150, "VIDEO"), post("Behind the scenes #local", 120)]),
    });
  const brandA = account(brand, followers);
  return {
    brand: brandA,
    competitors: competitors.map((c, i) => account(c, followers * (i + 2))),
    failed: [],
    creators: creators.map((handle, i) => ({ handle, mentionedBy: [brand, ...competitors.slice(0, i % 2)], tagsBack: i % 2 ? [brand] : [], onVeel: i % 3 === 0, mentions: 2, paid: i % 2, profile: null })),
    ads: [brand, ...competitors].map((username) => ({ username, error: null, ads: null })),
    nicheTags: ["local", "handmade"],
  };
}

async function demoBusiness(me: Actor, admin: Actor, brand: string, competitors: string[], creators: string[], steps: [string, string?][]) {
  const b = await s.createBusiness(me, { brand, competitors: competitors.join(",") });
  const id = String(b._id);
  await s.saveAnalysis(me, id, demoReport(brand, competitors, creators, 12_000));
  await s.saveBrandProfile(me, id, { products: "Candles, soaps", lookAndFeel: "Earthy, warm light", readinessScore: "65" });
  await s.saveAnalysis(me, id, demoReport(brand, competitors, creators, 12_800)); // second run: version history
  const shortlist = [];
  for (const handle of creators.slice(0, 2)) shortlist.push(await s.addCreator(me, id, { handle }));
  await s.submitToDataTeam(me, id);
  await s.setCreatorStatus(me, shortlist[0]._id, "contacted");
  await s.logOutreach(me, shortlist[0]._id, { channel: "instagram_dm", note: "Asked about interest and availability" });
  await s.createMeeting(me, id, {
    meetingDate: "2026-11-20",
    attendees: `${me.name}, Owner`,
    summary: "## Intro call\nThey want more reels and a local feel.",
    decisions: "Start with 2 creators",
    actionItems: `Send creator shortlist @${me.name.toLowerCase()} due:2026-11-27\n[x] Share rate card`,
    nextFollowUpDate: "2026-12-10",
  });
  const later = await s.createMeeting(admin, id, { meetingDate: "2026-12-02", attendees: `${me.name}, ${admin.name}`, summary: "Pricing check-in", nextFollowUpDate: "2026-12-16" });
  await s.updateMeeting(me, later._id, { summary: "Pricing check-in: they asked for a smaller first campaign" });
  const proposal = await s.createProposal(me, id, { title: `${brand} launch campaign`, notes: "Two reels, one carousel", creatorRequestIds: shortlist.map((c) => String(c._id)) });
  for (const [status, note] of steps) {
    if (status === "proposal_sent") await s.sendProposal(me, proposal._id);
    await s.changeStatus(me, id, { status, note });
  }
}

await connectDb();
const { SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, SUPER_ADMIN_NAME } = process.env;
if (!SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD || SUPER_ADMIN_PASSWORD.length < 8) {
  console.error("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (8+ characters) in .env.local");
  process.exit(1);
}
await mongoose.connection.syncIndexes();
const admin = await ensureUser(SUPER_ADMIN_NAME || "Super admin", SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, "super_admin");

if (process.env.NODE_ENV === "production") {
  console.log("NODE_ENV=production: demo members skipped");
} else {
  const demos: [string, string, [string, string[], string[], [string, string?][]][]][] = [
    ["Alice Demo", "alice@demo.local", [
      ["glowcandles", ["waxworks", "lumenco"], ["maya.makes", "studio_june", "localeats"], [["researching"], ["creators_lined_up"], ["proposal_sent"], ["meeting_scheduled"]]],
      ["northbrew", ["roastroom"], ["coffee.kim", "brewdaily"], [["researching"], ["lost", "Chose an agency"]]],
    ]],
    ["Bob Demo", "bob@demo.local", [
      ["fitfuel_bar", ["proteinpal", "snackwise"], ["gymwithsam", "runclub.ny", "eatclean.jo"], [["researching"], ["creators_lined_up"], ["proposal_sent"], ["negotiation"], ["won"]]],
      ["petpals_shop", ["furfriends"], ["doggo.dan", "catlady.co"], [["researching"], ["on_hold", "Waiting for Q1 budget"]]],
    ]],
  ];
  for (const [name, email, businesses] of demos) {
    const me = await ensureUser(name, email, DEMO_PASSWORD, "member");
    if (await Business.exists({ ownerId: me.id })) {
      console.log(`         ${email} already has businesses, demo data skipped`);
      continue;
    }
    for (const [brand, competitors, creators, steps] of businesses) await demoBusiness(me, admin, brand, competitors, creators, steps);
    console.log(`         ${email}: ${businesses.length} demo businesses (password ${DEMO_PASSWORD})`);
  }
}
await mongoose.disconnect();
