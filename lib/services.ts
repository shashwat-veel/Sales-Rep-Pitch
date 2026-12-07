import { createHash, randomBytes } from "node:crypto";
import mongoose, { isValidObjectId } from "mongoose";
import { analyzeAccount, parseHandles } from "./analyze.ts";
import { extractBrandKit } from "./brandkit.ts";
import { classifyPosts } from "./classifier.ts";
import { fetchCompanySignals } from "./signals.ts";
import { generateMeetingEmail } from "./meetingemail.ts";
import type { CheckedIdea, CompetitorInputs } from "./competitors.ts";
import { listLeads as fetchLeads } from "./leads.ts";
import { pitchFacts } from "./pitch.ts";
import { enhanceScript, generateProposalScript } from "./proposal.ts";
import {
  ActivityLog,
  AnalysisOutcome,
  Business,
  BusinessStatusHistory,
  CREATOR_STATUSES,
  CreatorRequest,
  MeetingNote,
  OUTREACH_CHANNELS,
  Outreach,
  Proposal,
  ROLES,
  Session,
  User,
} from "./models.ts";
import { BUSINESS_STATUSES, FOLLOW_UPS, INACTIVE, NOTE_REQUIRED, parseActionItems, statusLabel } from "./pipeline.ts";
import type { Pitch } from "./pitch.ts";
import type { Report } from "./report.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { diff, getOwned, HttpError, isAdmin, recordActivity, requireAuth, requireRole, scope, type Actor, type Id } from "./rbac.ts";

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE_SIZE = 50;
const LIST_SIZE = 25;
// Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = hashPassword("dummy-password");
// Only a hash of the session token is stored, so a leaked database can't be used to sign in.
const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bad = (msg: string) => new HttpError(400, msg);
const oneOf = <T extends readonly string[]>(list: T, v: unknown, what: string) => {
  if (!list.includes(v as string)) throw bad(`Invalid ${what}`);
  return v as T[number];
};

type Meta = { ip?: string | null; userAgent?: string | null };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toActor = (u: any, meta: Meta): Actor => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, ...meta });

/** Inclusive YYYY-MM-DD range on createdAt (or another date field). */
function dateRange(from?: unknown, to?: unknown, field = "createdAt") {
  const r: Record<string, Date> = {};
  if (str(from) && !isNaN(Date.parse(str(from)))) r.$gte = new Date(str(from));
  if (str(to) && !isNaN(Date.parse(str(to)))) r.$lt = new Date(Date.parse(str(to)) + 86_400_000);
  return Object.keys(r).length ? { [field]: r } : {};
}

// ---------------------------------------------------------------- auth

export async function login(email: unknown, password: unknown, meta: Meta = {}) {
  const user = await User.findOne({ email: str(email).toLowerCase(), status: "active" });
  // shortcut: no rate limit on attempts, fine on the internal network; add one before it is exposed publicly.
  const ok = verifyPassword(typeof password === "string" ? password : "", user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Wrong email or password, or the account is disabled");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await Session.create({ tokenHash: sha256(token), userId: user._id, expiresAt });
  user.lastLoginAt = new Date();
  await user.save();
  const actor = toActor(user, meta);
  await recordActivity(actor, { action: "auth.login", entityType: "user", entityId: user._id, summary: `${user.name} signed in` });
  return { token, expiresAt, actor };
}

export async function actorFromToken(token: string | undefined, meta: Meta = {}): Promise<Actor | null> {
  if (!token) return null;
  const session = await Session.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await User.findOne({ _id: session.userId, status: "active" });
  return user ? toActor(user, meta) : null;
}

export async function logout(actor: Actor | null, token: string | undefined) {
  const me = requireAuth(actor);
  if (token) await Session.deleteOne({ tokenHash: sha256(token) });
  await recordActivity(me, { action: "auth.logout", entityType: "user", entityId: me.id, summary: `${me.name} signed out` });
}

// ---------------------------------------------------------------- users (super admin only)

export async function listUsers(actor: Actor | null) {
  requireRole(actor, "super_admin");
  return User.find().select("-passwordHash").sort({ role: -1, name: 1 }).lean();
}

export async function createUser(actor: Actor | null, input: Record<string, unknown>) {
  const me = requireRole(actor, "super_admin");
  const name = str(input.name);
  const email = str(input.email).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const role = oneOf(ROLES, input.role ?? "member", "role");
  if (!name || !/^[^\s@]+@[^\s@]+$/.test(email) || password.length < 8) {
    throw bad("Enter a name, a valid email and a password of at least 8 characters");
  }
  if (await User.exists({ email })) throw new HttpError(409, "An account with that email already exists");
  const user = await User.create({ name, email, role, passwordHash: hashPassword(password) });
  await recordActivity(me, {
    action: "user.created",
    entityType: "user",
    entityId: user._id,
    summary: `${me.name} created ${role === "super_admin" ? "super admin" : "member"} ${name} (${email})`,
    after: { name, email, role },
  });
  return { id: String(user._id), name, email, role, status: user.status };
}

export async function updateUser(actor: Actor | null, id: unknown, input: Record<string, unknown>) {
  const me = requireRole(actor, "super_admin");
  if (!isValidObjectId(id)) throw new HttpError(404, "User not found");
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, "User not found");

  const patch = {
    name: input.name === undefined ? undefined : str(input.name) || undefined,
    role: input.role === undefined ? undefined : oneOf(ROLES, input.role, "role"),
    status: input.status === undefined ? undefined : oneOf(["active", "disabled"] as const, input.status, "status"),
  };
  const password = typeof input.password === "string" && input.password ? input.password : null;
  if (password && password.length < 8) throw bad("Password must be at least 8 characters");

  const losesAdmin = user.role === "super_admin" && user.status === "active" && (patch.role === "member" || patch.status === "disabled");
  if (losesAdmin) {
    // shortcut: check-then-write, not atomic; two admins demoting each other at the same instant could both pass.
    const others = await User.countDocuments({ _id: { $ne: user._id }, role: "super_admin", status: "active" });
    if (others === 0) throw new HttpError(409, "There must always be at least one active super admin");
  }

  const d = diff(user.toObject(), patch);
  if (!d.changed && !password) throw bad("Nothing to change");
  Object.assign(user, d.after);
  if (password) user.passwordHash = hashPassword(password);
  await user.save();
  if (d.after.status === "disabled" || password) await Session.deleteMany({ userId: user._id });

  const action = d.after.role
    ? "user.role_changed"
    : d.after.status === "disabled"
      ? "user.disabled"
      : d.after.status === "active"
        ? "user.enabled"
        : d.changed
          ? "user.updated"
          : "user.password_reset";
  await recordActivity(me, {
    action,
    entityType: "user",
    entityId: user._id,
    summary: `${me.name} ${action.replace("user.", "").replace("_", " ")} ${user.name}`,
    before: d.before,
    after: password ? { ...d.after, password: "reset" } : d.after,
  });
  return { id: String(user._id), name: user.name, email: user.email, role: user.role, status: user.status };
}

// ---------------------------------------------------------------- businesses

const competitorList = (v: unknown, brand: string) =>
  parseHandles(Array.isArray(v) ? v.join(",") : str(v))
    .filter((h) => h !== brand)
    .slice(0, 3);

/** Server-side paginated list. Members get their own live businesses; the super admin gets all, deleted included. */
/** Follow-up dates are calendar days (stored at UTC midnight); "today" is the UTC day. `now` is for tests. */
function followUpFilter(kind: string, now?: unknown) {
  const day = new Date(typeof now === "string" && now ? now : Date.now());
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  const end = new Date(start.getTime() + 86_400_000);
  if (kind === "none") return { nextFollowUpDate: null };
  if (kind === "overdue") return { nextFollowUpDate: { $lt: start } };
  if (kind === "today") return { nextFollowUpDate: { $gte: start, $lt: end } };
  return { nextFollowUpDate: { $gte: end } };
}

/** Header numbers for the pipeline: all live leads, active ones, joined Veel, and active leads with a follow-up due by today. */
export async function pipelineSummary(actor: Actor | null) {
  const me = requireAuth(actor);
  const live = { ...scope(me), deletedAt: null };
  const [total, active, joined, due] = await Promise.all([
    Business.countDocuments(live),
    Business.countDocuments({ ...live, status: { $nin: INACTIVE } }),
    Business.countDocuments({ ...live, status: "won" }),
    Business.countDocuments({ ...live, status: { $nin: INACTIVE }, $or: [followUpFilter("overdue"), followUpFilter("today")] }),
  ]);
  return { total, active, joined, due };
}

export async function listBusinesses(actor: Actor | null, f: Record<string, unknown> = {}) {
  const me = requireAuth(actor);
  const filter: Record<string, unknown> = { ...scope(me), ...dateRange(f.from, f.to) };
  if (f.status === "deleted" && isAdmin(me)) filter.deletedAt = { $ne: null };
  else if (f.status === "active") filter.status = { $nin: INACTIVE };
  else if (f.status) filter.status = oneOf(BUSINESS_STATUSES, f.status, "status");
  if (f.followUp) Object.assign(filter, followUpFilter(oneOf(FOLLOW_UPS.map((x) => x.id), f.followUp, "follow-up"), f.now));
  const q = str(f.q).replace(/^@/, "");
  if (q) {
    const re = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ name: re }, { brand: re }, { website: re }];
  }
  if (isAdmin(me) && isValidObjectId(f.ownerId)) filter.ownerId = f.ownerId;
  const sort: Record<string, 1 | -1> = f.sort === "created" ? { createdAt: -1, _id: -1 } : { updatedAt: -1, _id: -1 };
  const page = Math.max(1, Number(f.page) || 1);
  const [items, total] = await Promise.all([
    Business.find(filter).sort(sort).skip((page - 1) * LIST_SIZE).limit(LIST_SIZE).populate("ownerId", "name email").lean(),
    Business.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / LIST_SIZE)) };
}

export async function createBusiness(actor: Actor | null, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const [brand] = parseHandles(str(input.brand));
  if (!brand) throw bad("Enter a valid Instagram handle for the business");
  const competitors = competitorList(input.competitors, brand);
  const b = await Business.create({ ownerId: me.id, brand, competitors, name: str(input.name), website: str(input.website), niche: str(input.niche) });
  await BusinessStatusHistory.create({ businessId: b._id, ownerId: b.ownerId, fromStatus: null, toStatus: b.status, changedBy: me.id });
  await recordActivity(me, {
    action: "business.created",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Added business @${brand}${competitors.length ? ` with competitors ${competitors.map((c) => `@${c}`).join(", ")}` : ""}`,
    after: { brand, competitors },
  });
  return b;
}

/** Business info only. Status changes go through changeStatus so they are always in the history. */
export async function updateBusiness(actor: Actor | null, id: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, id, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const field = (k: string) => (input[k] === undefined ? undefined : str(input[k]));
  const patch = {
    name: field("name"),
    website: field("website"),
    niche: field("niche"),
    notes: field("notes"),
    competitors: input.competitors === undefined ? undefined : competitorList(input.competitors, b.brand),
  };
  const d = diff(b.toObject(), patch);
  if (!d.changed) throw bad("Nothing to change");
  Object.assign(b, d.after);
  await b.save();
  await recordActivity(me, {
    action: "business.updated",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Updated @${b.brand}: ${Object.keys(d.after).join(", ")}`,
    before: d.before,
    after: d.after,
  });
  return b;
}

export async function changeStatus(actor: Actor | null, id: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, id, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const to = oneOf(BUSINESS_STATUSES, input.status, "status");
  const note = str(input.note);
  if (to === b.status) throw bad("The business already has that status");
  if (NOTE_REQUIRED.includes(to) && !note) throw bad(`Give a reason for ${statusLabel(to)}`);
  const from = b.status;
  await BusinessStatusHistory.create({ businessId: b._id, ownerId: b.ownerId, fromStatus: from, toStatus: to, note, changedBy: me.id });
  b.status = to;
  await b.save();
  await recordActivity(me, {
    action: "business.status_changed",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `@${b.brand}: ${statusLabel(from)} → ${statusLabel(to)}${note ? ` (${note})` : ""}`,
    before: { status: from },
    after: { status: to, ...(note ? { note } : {}) },
  });
  return b;
}

export async function deleteBusiness(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, id, "Business not found");
  if (b.deletedAt) throw bad("Already deleted");
  b.deletedAt = new Date();
  await b.save();
  await recordActivity(me, { action: "business.deleted", entityType: "business", entityId: b._id, businessId: b._id, summary: `Deleted business @${b.brand}` });
}

/** Everything on a business's page except outcome data (see getOutcomes). */
export async function businessDetail(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, id, "Business not found");
  const q = { businessId: b._id, ...scope(me) };
  const [creators, outreach, proposals, meetings, statusHistory, activity, versions, pitch, brandToolkit, competitorIdeas] = await Promise.all([
    CreatorRequest.find(q).sort({ createdAt: 1 }).lean(),
    Outreach.find(q).sort({ createdAt: -1 }).lean(),
    Proposal.find(q).sort({ createdAt: -1 }).lean(),
    MeetingNote.find(q).sort({ meetingDate: -1, _id: -1 }).populate("createdBy", "name").populate("edits.editedBy", "name").lean(),
    BusinessStatusHistory.find({ businessId: b._id }).sort({ changedAt: -1, _id: -1 }).populate("changedBy", "name").lean(),
    ActivityLog.find({ businessId: b._id }).sort({ createdAt: -1, _id: -1 }).limit(200).populate("userId", "name").lean(),
    AnalysisOutcome.find({ businessId: b._id, kind: { $in: ["report", "brand_profile"] } }).select("kind version run generatedAt").sort({ version: -1 }).lean(),
    AnalysisOutcome.findOne({ businessId: b._id, kind: "pitch_summary" }).sort({ version: -1 }).populate("generatedBy", "name").lean(),
    AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).populate("generatedBy", "name").lean(),
    AnalysisOutcome.findOne({ businessId: b._id, kind: "competitor_suggestions" }).sort({ version: -1 }).populate("generatedBy", "name").lean(),
  ]);
  await b.populate("ownerId", "name email");
  // Prefer the saved, IG-enriched recommendations; otherwise show the fast live niche match.
  const recDoc = await AnalysisOutcome.findOne({ businessId: b._id, kind: "creator_recommendations" }).sort({ version: -1 }).lean();
  const recommendations = recDoc?.data
    ? { ...recDoc.data, enriched: true, generatedAt: recDoc.generatedAt }
    : { ...(await recommendCreators(me, b._id).catch(() => ({ keywords: [], items: [] as Record<string, unknown>[] }))), enriched: false };
  const pitchScript = await AnalysisOutcome.findOne({ businessId: b._id, kind: "pitch_script" }).sort({ version: -1 }).populate("generatedBy", "name").lean();
  const postClassification = await AnalysisOutcome.findOne({ businessId: b._id, kind: "post_classification" }).sort({ version: -1 }).populate("generatedBy", "name").lean();
  const companySignals = await AnalysisOutcome.findOne({ businessId: b._id, kind: "company_signals" }).sort({ version: -1 }).populate("generatedBy", "name").lean();
  return {
    business: b.toObject(),
    recommendations,
    postClassification,
    companySignals,
    creators,
    outreach,
    proposals,
    meetings,
    statusHistory,
    activity,
    runs: versions.filter((v) => v.kind === "report").map((v) => ({ run: v.run, generatedAt: v.generatedAt })),
    profileVersions: versions.filter((v) => v.kind === "brand_profile").map((v) => ({ version: v.version, run: v.run, generatedAt: v.generatedAt })),
    pitch,
    pitchScript,
    brandToolkit,
    competitorIdeas,
  };
}

// ---------------------------------------------------------------- saved outcomes (versioned)

/** Latest analysis run and brand profile by default; pass run / profileVersion to see an older one. */
export async function getOutcomes(actor: Actor | null, businessId: unknown, opt: Record<string, unknown> = {}) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  const run = Number(opt.run) || b.analysisRuns;
  const pv = Number(opt.profileVersion);
  const [profile, analysis] = await Promise.all([
    AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_profile", ...(pv ? { version: pv } : {}) }).sort({ version: -1 }).lean(),
    run ? AnalysisOutcome.find({ businessId: b._id, run, kind: { $ne: "brand_profile" } }).sort({ kind: 1, subject: 1 }).populate("generatedBy", "name").lean() : [],
  ]);
  return { latestRun: b.analysisRuns, run, profile, analysis };
}

type Outcome = { kind: string; data?: unknown };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any;

/** Rebuilds the Report one analysis run was saved from (see saveAnalysis). */
export function reportFromOutcomes(analysis: Outcome[]): Report {
  const pick = (kind: string) => analysis.find((x) => x.kind === kind)?.data as Data;
  // Runs saved before paid-post detection have no paidPosts.
  const account = (a: Data) => (a ? { paidPosts: [], ...a } : null);
  return {
    brand: account(pick("what_works")?.analysis),
    competitors: analysis.filter((x) => x.kind === "competitor" && (x.data as Data)?.analysis).map((x) => account((x.data as Data).analysis)),
    failed: pick("report")?.failed ?? [],
    creators: (pick("creator_suggestions")?.creators ?? []).map((c: Data) => ({ tagsBack: [], onVeel: false, ...c })),
    ads: pick("report")?.ads ?? [],
    nicheTags: pick("report")?.nicheTags ?? [],
  };
}

/** Saves Claude's talking points for one analysis run as a new pitch_summary version. */
export async function savePitch(actor: Actor | null, businessId: unknown, run: number, pitch: Pitch & { model: string }) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  if (!(run >= 1 && run <= b.analysisRuns)) throw bad("Run an analysis first");
  const version = (await nextVersions(b._id))("pitch_summary");
  const doc = await AnalysisOutcome.create({
    kind: "pitch_summary",
    subject: "",
    version,
    run,
    ownerId: b.ownerId,
    businessId: b._id,
    generatedAt: new Date(),
    generatedBy: me.id,
    data: { summary: pitch.summary, talkingPoints: pitch.talkingPoints, gap: pitch.gap, creatorAngle: pitch.creatorAngle, model: pitch.model },
  });
  await recordActivity(me, {
    action: "pitch.generated",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Wrote talking points v${version} for @${b.brand} (run ${run}, ${pitch.model})`,
  });
  return doc.toObject();
}

/** Rewrites the rep's pasted pitch script with the analysis findings woven in; saves it as a new pitch_script version. */
export async function enhancePitchScript(actor: Actor | null, businessId: unknown, runInput: unknown, baseScript: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const repScript = typeof baseScript === "string" ? baseScript.trim() : "";
  if (!repScript) throw bad("Paste your existing pitch script first.");
  const o = await getOutcomes(actor, b._id, { run: runInput });
  if (!o.run) throw bad("Run an analysis first, then incorporate your script.");
  const kitDoc = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).lean();
  const kit = kitDoc?.data
    ? { niche: kitDoc.data.niche, products: kitDoc.data.products, audience: kitDoc.data.audience, tone: kitDoc.data.tone }
    : null;
  const { script, model } = await enhanceScript(pitchFacts(reportFromOutcomes(o.analysis)), kit, repScript);
  const version = (await nextVersions(b._id))("pitch_script");
  const doc = await AnalysisOutcome.create({
    kind: "pitch_script",
    subject: "",
    version,
    run: o.run,
    ownerId: b.ownerId,
    businessId: b._id,
    generatedAt: new Date(),
    generatedBy: me.id,
    data: { script, repScript, model },
  });
  await recordActivity(me, {
    action: "pitch.script_incorporated",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Wove the findings into a pitch script v${version} for @${b.brand} (run ${o.run}, ${model})`,
  });
  return doc.toObject();
}

/** Businesses hiring UGC creators, from job boards. Any signed-in user; reads only, so no activity entry. */
export async function listLeads(actor: Actor | null, q: Record<string, unknown> = {}) {
  requireAuth(actor);
  return fetchLeads({ source: str(q.source), q: str(q.q) });
}

/** What Claude needs to propose competitors: the business, its latest brand toolkit and Instagram profile. */
export async function competitorInputs(actor: Actor | null, businessId: unknown): Promise<CompetitorInputs> {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const [kit, profile] = await Promise.all([
    AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).lean(),
    AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_profile" }).sort({ version: -1 }).lean(),
  ]);
  const k = (kit?.data ?? {}) as Data;
  const p = (profile?.data ?? {}) as Data;
  return {
    brand: b.brand,
    name: b.name || p.name || "",
    niche: b.niche || k.niche || p.niche || "",
    keywords: k.keywords ?? [],
    products: k.products || p.products || "",
    audience: k.audience ?? "",
    biography: p.biography ?? "",
    followers: p.followers ?? null,
    current: b.competitors,
  };
}

/** Saves Claude's checked competitor ideas as a new competitor_suggestions version. The rep applies them separately. */
export async function saveCompetitorIdeas(actor: Actor | null, businessId: unknown, result: { ideas: CheckedIdea[]; model: string }) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const version = (await nextVersions(b._id))("competitor_suggestions");
  const doc = await AnalysisOutcome.create({
    kind: "competitor_suggestions",
    subject: "",
    version,
    run: null,
    ownerId: b.ownerId,
    businessId: b._id,
    generatedAt: new Date(),
    generatedBy: me.id,
    data: { ideas: result.ideas, model: result.model },
  });
  const found = result.ideas.filter((i) => i.found).length;
  await recordActivity(me, {
    action: "competitors.suggested",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Suggested ${result.ideas.length} competitors for @${b.brand} (${found} found on Instagram, ${result.model})`,
  });
  return doc.toObject();
}

async function nextVersions(businessId: Id) {
  const rows = await AnalysisOutcome.aggregate([
    { $match: { businessId } },
    { $group: { _id: { k: "$kind", s: "$subject" }, v: { $max: "$version" } } },
  ]);
  const map = new Map(rows.map((r) => [`${r._id.k}|${r._id.s}`, r.v as number]));
  return (kind: string, subject = "") => (map.get(`${kind}|${subject}`) ?? 0) + 1;
}

const MANUAL_PROFILE_FIELDS = ["products", "lookAndFeel", "readinessScore"] as const;

/** Saves one analysis run (built from the Instagram report) as a new version of every outcome. */
export async function saveAnalysis(actor: Actor | null, businessId: unknown, report: Report) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const run = b.analysisRuns + 1;
  const generatedAt = new Date();
  const version = await nextVersions(b._id);
  const prev = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_profile" }).sort({ version: -1 }).lean();
  const manual = Object.fromEntries(MANUAL_PROFILE_FIELDS.map((k) => [k, prev?.data?.[k] ?? (k === "readinessScore" ? null : "")]));
  const brand = report.brand;
  const niche = brand?.topHashtags.slice(0, 5).map((t) => t.tag).join(", ") ?? "";

  const outcomes: { kind: string; subject?: string; data: unknown }[] = [
    {
      kind: "brand_profile",
      data: { name: brand?.name ?? "", username: b.brand, biography: brand?.biography ?? "", website: brand?.website ?? "", followers: brand?.followers ?? null, avatar: brand?.avatar ?? null, niche, ...manual },
    },
    {
      kind: "what_works",
      data: {
        analysis: brand,
        // Accounts the business itself tags: the closest signal to past creator collaborations.
        pastCollaborations: report.creators.filter((c) => c.mentionedBy.includes(b.brand)).map((c) => ({ handle: c.handle, mentions: c.mentions, paid: c.paid })),
      },
    },
    ...report.competitors.map((c) => ({ kind: "competitor", subject: c.username, data: { analysis: c } })),
    ...report.failed.filter((f) => f.handle !== b.brand).map((f) => ({ kind: "competitor", subject: f.handle, data: { error: f.error } })),
    {
      kind: "creator_suggestions",
      data: {
        creators: report.creators.map((c) => ({
          ...c,
          profile: c.profile && {
            name: c.profile.name,
            biography: c.profile.biography,
            avatar: c.profile.avatar,
            followers: c.profile.followers,
            engagementRate: c.profile.engagementRate,
            topHashtags: c.profile.topHashtags,
            topMentions: c.profile.topMentions,
            sharedHashtags: c.profile.sharedHashtags,
          },
        })),
      },
    },
    {
      kind: "report",
      data: {
        brand: b.brand,
        competitors: b.competitors,
        accountsFound: (brand ? 1 : 0) + report.competitors.length,
        creatorsFound: report.creators.length,
        failed: report.failed,
        nicheTags: report.nicheTags,
        ads: report.ads,
      },
    },
  ];
  await AnalysisOutcome.insertMany(
    outcomes.map((o) => ({ ...o, subject: o.subject ?? "", version: version(o.kind, o.subject), run, ownerId: b.ownerId, businessId: b._id, generatedAt, generatedBy: me.id })),
  );

  b.analysisRuns = run;
  if (!b.name && brand?.name) b.name = brand.name;
  if (!b.website && brand?.website) b.website = brand.website;
  if (!b.niche && niche) b.niche = niche;
  await b.save();
  await recordActivity(me, {
    action: "analysis.generated",
    entityType: "business",
    entityId: b._id,
    businessId: b._id,
    summary: `Analysis run ${run} for @${b.brand}: ${outcomes.length} outcomes saved, ${report.creators.length} creators found`,
    after: { run, failed: report.failed.map((f) => f.handle) },
  });
  return { run };
}

/** Manual brand-profile fields (products, look and feel, readiness score) saved as a new version. */
export async function saveBrandProfile(actor: Actor | null, businessId: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const prev = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_profile" }).sort({ version: -1 }).lean();
  const score = input.readinessScore === undefined || input.readinessScore === "" ? null : Number(input.readinessScore);
  if (score !== null && !(Number.isInteger(score) && score >= 0 && score <= 100)) throw bad("Readiness score must be a whole number from 0 to 100");
  const patch = { products: str(input.products), lookAndFeel: str(input.lookAndFeel), readinessScore: score };
  const d = diff(prev?.data ?? {}, patch);
  if (!d.changed) throw bad("Nothing to change");
  const version = (prev?.version ?? 0) + 1;
  const o = await AnalysisOutcome.create({
    ownerId: b.ownerId,
    businessId: b._id,
    kind: "brand_profile",
    version,
    run: null,
    data: { ...(prev?.data ?? { username: b.brand }), ...patch },
    generatedAt: new Date(),
    generatedBy: me.id,
  });
  await recordActivity(me, {
    action: "brand_profile.updated",
    entityType: "analysis_outcome",
    entityId: o._id,
    businessId: b._id,
    summary: `Edited the brand profile of @${b.brand} (version ${version}): ${Object.keys(d.after).join(", ")}`,
    before: d.before,
    after: d.after,
  });
  return o;
}

/** Extracts the brand toolkit + niche from the business's own website (Claude) and saves it as a new version. */
export async function extractBrandToolkit(actor: Actor | null, businessId: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  if (!b.website) throw bad("Add the business website first (Business details), then extract the toolkit.");
  const kit = await extractBrandKit(b.website);
  const prev = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).lean();
  const version = (prev?.version ?? 0) + 1;
  const o = await AnalysisOutcome.create({
    ownerId: b.ownerId,
    businessId: b._id,
    kind: "brand_toolkit",
    version,
    run: null,
    data: kit,
    generatedAt: new Date(),
    generatedBy: me.id,
  });
  // Fill the business niche from the toolkit when it's still blank, so matching has something to work with.
  if (!b.niche && kit.niche) {
    b.niche = kit.niche;
    await b.save();
  }
  await recordActivity(me, {
    action: "brand_toolkit.extracted",
    entityType: "analysis_outcome",
    entityId: o._id,
    businessId: b._id,
    summary: `Extracted the brand toolkit of @${b.brand} from ${kit.sourceUrl} (version ${version}): ${kit.niche || "no niche"}, ${kit.colors.length} colours`,
    after: { niche: kit.niche, colors: kit.colors.length, keywords: kit.keywords.length },
  });
  return o;
}

/**
 * Best-suited creators from the Veel pool (cerberus_creators replica), matched on the business's niche keywords
 * (brand toolkit keywords + niche words) against each creator's most-used hashtags. Ranked by hashtag overlap, then followers.
 */
export async function recommendCreators(actor: Actor | null, businessId: unknown, limit = 12) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  const kit = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).lean();
  const kw = new Set<string>();
  for (const k of (kit?.data?.keywords as string[] | undefined) ?? []) kw.add(String(k).toLowerCase());
  for (const w of str(b.niche).toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 2) kw.add(w);
  // Drop keywords that are really the business's or a competitor's own name/handle, not a niche signal.
  const exclude = new Set<string>();
  for (const h of [b.brand, ...((b.competitors as string[] | undefined) ?? [])]) {
    const hl = String(h).toLowerCase();
    exclude.add(hl.replace(/[^a-z0-9]/g, ""));
    for (const w of hl.split(/[^a-z0-9]+/)) if (w.length > 2) exclude.add(w);
  }
  const keywords = [...kw].filter((k) => !exclude.has(k)).slice(0, 20);
  if (keywords.length === 0) return { keywords, items: [] as Record<string, unknown>[] };
  try {
    const items = await mongoose.connection
      .collection("cerberus_creators")
      .aggregate([
        { $match: { hashtags: { $in: keywords } } },
        { $addFields: { matched: { $setIntersection: ["$hashtags", keywords] } } },
        { $addFields: { matches: { $size: "$matched" } } },
        { $sort: { matches: -1, followers: -1 } },
        { $limit: limit },
        { $project: { _id: 0, handle: 1, fullName: 1, followers: 1, avatarUrl: 1, matched: 1, matches: 1, collabCount: 1 } },
      ])
      .toArray();
    return { keywords, items };
  } catch {
    // Replica not synced yet — recommend nothing rather than fail.
    return { keywords, items: [] as Record<string, unknown>[] };
  }
}

/** Enriches the niche-matched creators with live Instagram data (engagement, avatar) and saves them as a version. */
export async function saveRecommendations(actor: Actor | null, businessId: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const { keywords, items } = await recommendCreators(me, b._id, 12);
  if (keywords.length === 0) throw bad("Set a niche or extract the brand toolkit first, then recommend creators.");
  if (items.length === 0) throw bad("No creators in the Veel pool match this niche yet.");
  // Live Instagram engagement/avatar for the matched handles (cached per handle).
  const enriched = await Promise.all(
    items.map(async (c) => {
      const handle = c.handle as string;
      const { fetchAccount } = await import("./instagram.ts"); // lazy: keeps next/cache out of node --test
      const r = await fetchAccount(handle);
      if (!r.ok) return { ...c, engagementRate: null, igFollowers: null };
      const p = analyzeAccount(r.account);
      return { ...c, engagementRate: p.engagementRate, igFollowers: p.followers, avatarUrl: p.avatar ?? c.avatarUrl, fullName: p.name ?? c.fullName };
    }),
  );
  // Best engagement first among the niche matches.
  enriched.sort((x, y) => (y.engagementRate ?? -1) - (x.engagementRate ?? -1));
  const version = (await nextVersions(b._id))("creator_recommendations");
  const o = await AnalysisOutcome.create({
    ownerId: b.ownerId,
    businessId: b._id,
    kind: "creator_recommendations",
    version,
    run: null,
    data: { keywords, items: enriched },
    generatedAt: new Date(),
    generatedBy: me.id,
  });
  await recordActivity(me, {
    action: "creators.recommended",
    entityType: "analysis_outcome",
    entityId: o._id,
    businessId: b._id,
    summary: `Recommended ${enriched.length} creators for @${b.brand} from the Veel pool (niche: ${keywords.slice(0, 5).join(", ")})`,
  });
  return o;
}

/** Classifies the business's notable posts (theme/product/collab) with the LLM and saves them as a version. */
export async function classifyBrandPosts(actor: Actor | null, businessId: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const o = await getOutcomes(actor, b._id, {});
  if (!o.run) throw bad("Run an analysis first, then classify posts.");
  const brand = reportFromOutcomes(o.analysis).brand;
  const posts = (brand?.aboveNormal ?? []).slice(0, 15);
  if (posts.length === 0) throw bad("No above-normal posts to classify in the latest run.");
  const { tags, model } = await classifyPosts(posts.map((p) => ({ caption: p.caption, format: p.format })));
  const items = posts.map((p, i) => ({ format: p.format, lift: p.lift, interactions: p.interactions, permalink: p.permalink, caption: p.caption.slice(0, 200), ...tags[i] }));
  const counts = new Map<string, number>();
  for (const t of tags) if (t.theme) counts.set(t.theme, (counts.get(t.theme) ?? 0) + 1);
  const themes = [...counts].sort((x, y) => y[1] - x[1]).map(([theme, count]) => ({ theme, count }));
  const version = (await nextVersions(b._id))("post_classification");
  const doc = await AnalysisOutcome.create({
    ownerId: b.ownerId,
    businessId: b._id,
    kind: "post_classification",
    version,
    run: o.run,
    data: { items, themes, model },
    generatedAt: new Date(),
    generatedBy: me.id,
  });
  await recordActivity(me, {
    action: "posts.classified",
    entityType: "analysis_outcome",
    entityId: doc._id,
    businessId: b._id,
    summary: `Classified ${items.length} posts of @${b.brand} (themes: ${themes.slice(0, 4).map((t) => t.theme).join(", ")})`,
  });
  return doc;
}

/**
 * Pipeline analytics for the team (admins) or the rep (members): current status distribution, how many businesses
 * entered each status per month (from the status history), and the creator-outreach funnel.
 */
/** Pulls recent company signals (funding, launches, news) with grounded web search and saves them as a version. */
export async function fetchBusinessSignals(actor: Actor | null, businessId: unknown) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const signals = await fetchCompanySignals({ name: b.name, brand: b.brand, website: b.website, niche: b.niche });
  const version = (await nextVersions(b._id))("company_signals");
  const o = await AnalysisOutcome.create({
    ownerId: b.ownerId,
    businessId: b._id,
    kind: "company_signals",
    version,
    run: null,
    data: signals,
    generatedAt: new Date(),
    generatedBy: me.id,
  });
  await recordActivity(me, {
    action: "signals.fetched",
    entityType: "analysis_outcome",
    entityId: o._id,
    businessId: b._id,
    summary: `Pulled company signals for @${b.brand} (${signals.sources.length} sources) with ${signals.model}`,
  });
  return o;
}

export async function pipelineAnalytics(actor: Actor | null) {
  const me = requireAuth(actor);
  const [businesses, history, creators] = await Promise.all([
    Business.find({ ...scope(me), deletedAt: null }).select("status").lean(),
    BusinessStatusHistory.find(scope(me)).select("businessId toStatus changedAt").lean(),
    CreatorRequest.find({ ...scope(me), deletedAt: null }).select("status").lean(),
  ]);
  const tally = <T>(rows: T[], key: (r: T) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return m;
  };
  const byStatusMap = tally(businesses, (b) => b.status);
  const creatorMap = tally(creators, (c) => c.status);
  // month (YYYY-MM) -> status -> live businesses that entered that status that month. Each business counts once per
  // stage and month, and deleted businesses are left out, so this agrees with the "by stage" numbers.
  const live = new Set(businesses.map((b) => String(b._id)));
  const seen = new Set<string>();
  const months = new Map<string, Map<string, number>>();
  for (const h of history) {
    const m = new Date(h.changedAt).toISOString().slice(0, 7);
    const once = `${m}|${h.toStatus}|${h.businessId}`;
    if (!live.has(String(h.businessId)) || seen.has(once)) continue;
    seen.add(once);
    const row = months.get(m) ?? new Map<string, number>();
    row.set(h.toStatus, (row.get(h.toStatus) ?? 0) + 1);
    months.set(m, row);
  }
  const enteredByMonth = [...months.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 12)
    .map(([month, row]) => ({ month, counts: Object.fromEntries(row) as Record<string, number> }));
  return {
    total: businesses.length,
    byStatus: BUSINESS_STATUSES.map((status) => ({ status, n: byStatusMap.get(status) ?? 0 })),
    creatorFunnel: CREATOR_STATUSES.map((status) => ({ status, n: creatorMap.get(status) ?? 0 })),
    enteredByMonth,
  };
}

// ---------------------------------------------------------------- meeting minutes

function toDate(v: unknown, what: string): Date | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v));
  if (isNaN(d.getTime())) throw bad(`Invalid ${what}`);
  return d;
}

function meetingFields(input: Record<string, unknown>) {
  const items = input.actionItems;
  return {
    meetingDate: toDate(input.meetingDate, "meeting date"),
    attendees:
      input.attendees === undefined
        ? undefined
        : (Array.isArray(input.attendees) ? input.attendees.map(String) : str(input.attendees).split(/[,\n]/)).map((s) => s.trim()).filter(Boolean),
    summary: input.summary === undefined ? undefined : str(input.summary),
    decisions: input.decisions === undefined ? undefined : str(input.decisions),
    actionItems:
      items === undefined
        ? undefined
        : (Array.isArray(items) ? items : parseActionItems(str(items))).map((i: Record<string, unknown>) => ({
            text: str(i.text),
            assignee: str(i.assignee),
            dueDate: toDate(i.dueDate ?? null, "due date") ?? null,
            done: Boolean(i.done),
          })).filter((i) => i.text),
    nextFollowUpDate: toDate(input.nextFollowUpDate, "follow-up date"),
    recordingLink: input.recordingLink === undefined ? undefined : str(input.recordingLink),
  };
}

/** Meeting count and the latest meeting's follow-up date, stored on the business for the list. */
async function refreshMeetingStats(businessId: Id) {
  const notes = await MeetingNote.find({ businessId, deletedAt: null }).sort({ meetingDate: -1, _id: -1 }).select("nextFollowUpDate").lean();
  await Business.updateOne({ _id: businessId }, { meetingCount: notes.length, nextFollowUpDate: notes[0]?.nextFollowUpDate ?? null });
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export async function createMeeting(actor: Actor | null, businessId: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const b = await getOwned(Business, me, businessId, "Business not found");
  if (b.deletedAt) throw bad("This business was deleted");
  const f = meetingFields(input);
  if (!f.meetingDate) throw bad("Enter the meeting date");
  const m = await MeetingNote.create({ ...f, meetingDate: f.meetingDate, ownerId: b.ownerId, businessId: b._id, createdBy: me.id });
  await refreshMeetingStats(b._id);
  await recordActivity(me, {
    action: "meeting.created",
    entityType: "meeting_note",
    entityId: m._id,
    businessId: b._id,
    summary: `Added minutes for the ${day(f.meetingDate)} meeting with @${b.brand}`,
    after: { meetingDate: f.meetingDate, nextFollowUpDate: f.nextFollowUpDate ?? null },
  });
  return m;
}

export async function updateMeeting(actor: Actor | null, id: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const m = await getOwned(MeetingNote, me, id, "Meeting not found");
  if (m.deletedAt) throw bad("These minutes were deleted");
  const f = meetingFields(input);
  if (f.meetingDate === null) throw bad("Enter the meeting date");
  const d = diff(m.toObject(), f);
  if (!d.changed) throw bad("Nothing to change");
  Object.assign(m, d.after);
  m.edits.push({
    editedBy: me.id,
    editedAt: new Date(),
    changes: Object.fromEntries(Object.keys(d.after).map((k) => [k, { from: d.before[k], to: d.after[k] }])),
  });
  await m.save();
  await refreshMeetingStats(m.businessId);
  await recordActivity(me, {
    action: "meeting.updated",
    entityType: "meeting_note",
    entityId: m._id,
    businessId: m.businessId,
    summary: `Edited the ${day(m.meetingDate)} meeting minutes: ${Object.keys(d.after).join(", ")}`,
    before: d.before,
    after: d.after,
  });
  return m;
}

/** Drafts a post-meeting recap email from the meeting's minutes and saves it on the meeting. */
export async function draftMeetingEmail(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const m = await getOwned(MeetingNote, me, id, "Meeting not found");
  if (m.deletedAt) throw bad("This meeting was deleted");
  const b = await getOwned(Business, me, m.businessId, "Business not found");
  const email = await generateMeetingEmail({
    business: b.name || b.brand,
    meetingDate: m.meetingDate,
    attendees: m.attendees,
    summary: m.summary,
    decisions: m.decisions,
    actionItems: (m.actionItems ?? []).map((a: { text?: string }) => a.text).filter(Boolean),
    nextFollowUpDate: m.nextFollowUpDate,
  });
  m.recapEmail = `Subject: ${email.subject}\n\n${email.body}`;
  await m.save();
  await recordActivity(me, {
    action: "meeting.email_drafted",
    entityType: "meeting_note",
    entityId: m._id,
    businessId: b._id,
    summary: `Drafted a recap email for the ${new Date(m.meetingDate).toISOString().slice(0, 10)} meeting with @${b.brand}`,
  });
  return m;
}

export async function deleteMeeting(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const m = await getOwned(MeetingNote, me, id, "Meeting not found");
  if (m.deletedAt) throw bad("Already deleted");
  m.deletedAt = new Date();
  await m.save();
  await refreshMeetingStats(m.businessId);
  await recordActivity(me, { action: "meeting.deleted", entityType: "meeting_note", entityId: m._id, businessId: m.businessId, summary: `Deleted the ${day(m.meetingDate)} meeting minutes` });
}

// ---------------------------------------------------------------- creator shortlist

export async function addCreator(actor: Actor | null, businessId: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const p = await getOwned(Business, me, businessId, "Business not found");
  if (p.deletedAt) throw bad("This business was deleted");
  const [handle] = parseHandles(str(input.handle));
  if (!handle) throw bad("Enter a valid Instagram handle");
  if (await CreatorRequest.exists({ businessId: p._id, handle, deletedAt: null })) throw new HttpError(409, `@${handle} is already on the shortlist`);
  const c = await CreatorRequest.create({ ownerId: p.ownerId, businessId: p._id, handle });
  await recordActivity(me, {
    action: "creator.shortlisted",
    entityType: "creator_request",
    entityId: c._id,
    businessId: p._id,
    summary: `Shortlisted @${handle} for @${p.brand}`,
    after: { handle, status: c.status },
  });
  return c;
}

export async function setCreatorStatus(actor: Actor | null, id: unknown, status: unknown) {
  const me = requireAuth(actor);
  const c = await getOwned(CreatorRequest, me, id, "Creator not found");
  if (c.deletedAt) throw bad("This creator was removed");
  const d = diff(c.toObject(), { status: oneOf(CREATOR_STATUSES, status, "status") });
  if (!d.changed) throw bad("Nothing to change");
  c.status = d.after.status;
  await c.save();
  await recordActivity(me, {
    action: "creator.status_changed",
    entityType: "creator_request",
    entityId: c._id,
    businessId: c.businessId,
    summary: `@${c.handle}: ${d.before.status} → ${d.after.status}`,
    before: d.before,
    after: d.after,
  });
  return c;
}

/** "Request creators": every shortlisted creator still at Requested goes to the data team. */
export async function submitToDataTeam(actor: Actor | null, businessId: unknown) {
  const me = requireAuth(actor);
  const p = await getOwned(Business, me, businessId, "Business not found");
  const pending = await CreatorRequest.find({ businessId: p._id, status: "requested", deletedAt: null }).lean();
  if (pending.length === 0) throw bad("No creators at Requested to send");
  await CreatorRequest.updateMany({ _id: { $in: pending.map((c) => c._id) } }, { status: "with_data_team" });
  const handles = pending.map((c) => c.handle);
  await recordActivity(me, {
    action: "creator.submitted",
    entityType: "business",
    entityId: p._id,
    businessId: p._id,
    summary: `Sent ${handles.length} creator${handles.length > 1 ? "s" : ""} to the data team for @${p.brand}`,
    after: { handles, status: "with_data_team" },
  });
  return { count: handles.length };
}

export async function removeCreator(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const c = await getOwned(CreatorRequest, me, id, "Creator not found");
  if (c.deletedAt) throw bad("Already removed");
  c.deletedAt = new Date();
  await c.save();
  await recordActivity(me, { action: "creator.removed", entityType: "creator_request", entityId: c._id, businessId: c.businessId, summary: `Removed @${c.handle} from the shortlist` });
}

// ---------------------------------------------------------------- outreach (recorded, not sent from here)

export async function logOutreach(actor: Actor | null, creatorRequestId: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const c = await getOwned(CreatorRequest, me, creatorRequestId, "Creator not found");
  if (c.deletedAt) throw bad("This creator was removed");
  const channel = oneOf(OUTREACH_CHANNELS, input.channel, "channel");
  const note = str(input.note);
  const o = await Outreach.create({ ownerId: c.ownerId, businessId: c.businessId, creatorRequestId: c._id, channel, note });
  await recordActivity(me, {
    action: "outreach.sent",
    entityType: "outreach",
    entityId: o._id,
    businessId: c.businessId,
    summary: `Contacted @${c.handle} by ${channel.replace("_", " ")}`,
    after: { channel, note },
  });
  return o;
}

export async function deleteOutreach(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const o = await getOwned(Outreach, me, id, "Outreach not found");
  if (o.deletedAt) throw bad("Already deleted");
  o.deletedAt = new Date();
  await o.save();
  await recordActivity(me, { action: "outreach.deleted", entityType: "outreach", entityId: o._id, businessId: o.businessId, summary: `Deleted an outreach record` });
}

// ---------------------------------------------------------------- proposals

async function creatorIdsFor(businessId: Id, ids: unknown) {
  const list = (Array.isArray(ids) ? ids : ids ? [ids] : []).filter(isValidObjectId);
  const found = await CreatorRequest.find({ _id: { $in: list }, businessId, deletedAt: null }).select("_id").lean();
  return found.map((c) => String(c._id));
}

export async function createProposal(actor: Actor | null, businessId: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const p = await getOwned(Business, me, businessId, "Business not found");
  if (p.deletedAt) throw bad("This business was deleted");
  const title = str(input.title);
  if (!title) throw bad("Give the proposal a title");
  const creatorRequestIds = await creatorIdsFor(p._id, input.creatorRequestIds);
  const pr = await Proposal.create({ ownerId: p.ownerId, businessId: p._id, title, notes: str(input.notes), creatorRequestIds });
  await recordActivity(me, {
    action: "proposal.created",
    entityType: "proposal",
    entityId: pr._id,
    businessId: p._id,
    summary: `Created draft proposal "${title}" for @${p.brand} with ${creatorRequestIds.length} creators`,
    after: { title, creators: creatorRequestIds.length },
  });
  return pr;
}

export async function updateProposal(actor: Actor | null, id: unknown, input: Record<string, unknown>) {
  const me = requireAuth(actor);
  const pr = await getOwned(Proposal, me, id, "Proposal not found");
  if (pr.deletedAt) throw bad("This proposal was deleted");
  const patch = {
    title: input.title === undefined ? undefined : str(input.title) || undefined,
    notes: input.notes === undefined ? undefined : str(input.notes),
    creatorRequestIds: input.creatorRequestIds === undefined ? undefined : await creatorIdsFor(pr.businessId, input.creatorRequestIds),
  };
  const d = diff(pr.toObject(), patch);
  if (!d.changed) throw bad("Nothing to change");
  Object.assign(pr, d.after);
  await pr.save();
  await recordActivity(me, {
    action: "proposal.updated",
    entityType: "proposal",
    entityId: pr._id,
    businessId: pr.businessId,
    summary: `Edited proposal "${pr.title}": ${Object.keys(d.after).join(", ")}`,
    before: d.before,
    after: d.after,
  });
  return pr;
}

export async function sendProposal(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const pr = await getOwned(Proposal, me, id, "Proposal not found");
  if (pr.deletedAt) throw bad("This proposal was deleted");
  if (pr.status === "sent") throw bad("Already sent");
  pr.status = "sent";
  pr.sentAt = new Date();
  await pr.save();
  await recordActivity(me, {
    action: "proposal.sent",
    entityType: "proposal",
    entityId: pr._id,
    businessId: pr.businessId,
    summary: `Marked proposal "${pr.title}" as sent`,
    before: { status: "draft" },
    after: { status: "sent" },
  });
  return pr;
}

/** Drafts the proposal's script with Claude from the business's latest analysis + brand toolkit, into its notes. */
export async function draftProposalScript(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const pr = await getOwned(Proposal, me, id, "Proposal not found");
  if (pr.deletedAt) throw bad("This proposal was deleted");
  const b = await getOwned(Business, me, pr.businessId, "Business not found");
  const o = await getOutcomes(actor, b._id, {});
  if (!o.run) throw bad("Run an analysis first, then draft the script.");
  const kitDoc = await AnalysisOutcome.findOne({ businessId: b._id, kind: "brand_toolkit" }).sort({ version: -1 }).lean();
  const kit = kitDoc?.data
    ? { niche: kitDoc.data.niche, products: kitDoc.data.products, audience: kitDoc.data.audience, tone: kitDoc.data.tone }
    : null;
  const { script, model } = await generateProposalScript(pitchFacts(reportFromOutcomes(o.analysis)), kit);
  pr.notes = script;
  await pr.save();
  await recordActivity(me, {
    action: "proposal.script_drafted",
    entityType: "proposal",
    entityId: pr._id,
    businessId: b._id,
    summary: `Drafted the proposal script for "${pr.title}" with ${model}`,
  });
  return pr;
}

export async function deleteProposal(actor: Actor | null, id: unknown) {
  const me = requireAuth(actor);
  const pr = await getOwned(Proposal, me, id, "Proposal not found");
  if (pr.deletedAt) throw bad("Already deleted");
  pr.deletedAt = new Date();
  await pr.save();
  await recordActivity(me, { action: "proposal.deleted", entityType: "proposal", entityId: pr._id, businessId: pr.businessId, summary: `Deleted proposal "${pr.title}"` });
}

// ---------------------------------------------------------------- super admin views

export async function listActivity(actor: Actor | null, f: Record<string, unknown> = {}) {
  requireRole(actor, "super_admin");
  const filter: Record<string, unknown> = { ...dateRange(f.from, f.to) };
  if (isValidObjectId(f.userId)) filter.userId = f.userId;
  if (str(f.action)) filter.action = { $regex: `^${escapeRegex(str(f.action))}` }; // "meeting." matches every meeting action
  const page = Math.max(1, Number(f.page) || 1);
  const [items, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate("userId", "name email").lean(),
    ActivityLog.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Everything one member has done or owns, deleted records included. */
export async function memberOverview(actor: Actor | null, userId: unknown) {
  requireRole(actor, "super_admin");
  if (!isValidObjectId(userId)) throw new HttpError(404, "User not found");
  const user = await User.findById(userId).select("-passwordHash").lean();
  if (!user) throw new HttpError(404, "User not found");
  const q = { ownerId: user._id };
  const [businesses, creators, proposals, meetings, activity] = await Promise.all([
    Business.find(q).sort({ updatedAt: -1 }).lean(),
    CreatorRequest.find(q).sort({ updatedAt: -1 }).lean(),
    Proposal.find(q).sort({ updatedAt: -1 }).lean(),
    MeetingNote.find(q).sort({ meetingDate: -1 }).lean(),
    ActivityLog.find({ userId: user._id }).sort({ createdAt: -1, _id: -1 }).limit(300).lean(),
  ]);
  return { user, businesses, creators, proposals, meetings, activity };
}

/** Per member: live businesses by status, creators confirmed, proposals sent. */
/** With from/to: businesses added, proposals sent and creators confirmed (last updated) in that period. */
export async function dashboard(actor: Actor | null, f: Record<string, unknown> = {}) {
  requireRole(actor, "super_admin");
  const count = async (M: typeof CreatorRequest | typeof Proposal, match: Record<string, unknown>): Promise<Map<string, number>> =>
    new Map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (await (M as any).aggregate([{ $match: { deletedAt: null, ...match } }, { $group: { _id: "$ownerId", n: { $sum: 1 } } }])).map(
        (r: { _id: unknown; n: number }) => [String(r._id), r.n],
      ),
    );
  const [users, byStatus, confirmed, sent] = await Promise.all([
    User.find().select("-passwordHash").sort({ role: -1, name: 1 }).lean(),
    Business.aggregate([{ $match: { deletedAt: null, ...dateRange(f.from, f.to) } }, { $group: { _id: { o: "$ownerId", s: "$status" }, n: { $sum: 1 } } }]),
    // shortcut: no confirmedAt is stored, so updatedAt stands in for when a creator was confirmed.
    count(CreatorRequest, { status: "confirmed", ...dateRange(f.from, f.to, "updatedAt") }),
    count(Proposal, { status: "sent", ...dateRange(f.from, f.to, "sentAt") }),
  ]);
  const rows = users.map((u) => {
    const mine = byStatus.filter((r) => String(r._id.o) === String(u._id));
    const statuses = Object.fromEntries(BUSINESS_STATUSES.map((s) => [s, mine.find((r) => r._id.s === s)?.n ?? 0]));
    return {
      user: u,
      businesses: mine.reduce((t, r) => t + r.n, 0),
      byStatus: statuses,
      creatorsConfirmed: confirmed.get(String(u._id)) ?? 0,
      proposalsSent: sent.get(String(u._id)) ?? 0,
    };
  });
  const totals = Object.fromEntries(BUSINESS_STATUSES.map((s) => [s, rows.reduce((t, r) => t + r.byStatus[s], 0)]));
  return { rows, totals };
}
