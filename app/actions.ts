"use server";

import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestMeta, SESSION_COOKIE } from "@/lib/api";
import { connectDb } from "@/lib/mongo";
import { suggestCompetitors } from "@/lib/competitors";
import { fetchAccount } from "@/lib/instagram";
import { generatePitch, pitchFacts } from "@/lib/pitch";
import { HttpError, type Actor } from "@/lib/rbac";
import { buildReport } from "@/lib/report";
import * as s from "@/lib/services";
import { currentActor } from "@/lib/session";

type Fields = Record<string, unknown>;

/** Allow-listed form operations. Each service checks the session and ownership itself. */
const OPS: Record<string, (a: Actor | null, f: Fields) => Promise<unknown>> = {
  "business.update": (a, f) => s.updateBusiness(a, f.id, f),
  "business.status": (a, f) => s.changeStatus(a, f.id, f),
  "business.delete": (a, f) => s.deleteBusiness(a, f.id),
  "brand_profile.save": (a, f) => s.saveBrandProfile(a, f.id, f),
  "brandkit.extract": (a, f) => s.extractBrandToolkit(a, f.id),
  "meeting.create": (a, f) => s.createMeeting(a, f.id, f),
  "meeting.update": (a, f) => s.updateMeeting(a, f.meetingId, f),
  "meeting.draft_email": (a, f) => s.draftMeetingEmail(a, f.meetingId),
  "meeting.delete": (a, f) => s.deleteMeeting(a, f.meetingId),
  "creator.add": (a, f) => s.addCreator(a, f.id, f),
  "creators.recommend": (a, f) => s.saveRecommendations(a, f.id),
  "posts.classify": (a, f) => s.classifyBrandPosts(a, f.id),
  "signals.fetch": (a, f) => s.fetchBusinessSignals(a, f.id),
  "creator.status": (a, f) => s.setCreatorStatus(a, f.creatorId, f.status),
  "creator.remove": (a, f) => s.removeCreator(a, f.creatorId),
  "creator.submit": (a, f) => s.submitToDataTeam(a, f.id),
  "outreach.create": (a, f) => s.logOutreach(a, f.creatorId, f),
  "outreach.delete": (a, f) => s.deleteOutreach(a, f.outreachId),
  "proposal.create": (a, f) => s.createProposal(a, f.id, f),
  "proposal.update": (a, f) => s.updateProposal(a, f.proposalId, f),
  "proposal.draft_script": (a, f) => s.draftProposalScript(a, f.proposalId),
  "proposal.send": (a, f) => s.sendProposal(a, f.proposalId),
  "proposal.delete": (a, f) => s.deleteProposal(a, f.proposalId),
  "user.create": (a, f) => s.createUser(a, f),
  "user.update": (a, f) => s.updateUser(a, f.userId, f),
  "analysis.run": (a, f) => runAnalysis(a, f.id),
  "pitch.write": (a, f) => writePitch(a, f.id, f.run),
  "pitch.enhance_script": (a, f) => s.enhancePitchScript(a, f.id, f.run, f.script),
  "competitors.suggest": (a, f) => findCompetitors(a, f.id),
};

function fields(form: FormData): Fields {
  const f: Fields = {};
  for (const k of new Set(form.keys())) {
    if (k.startsWith("$ACTION")) continue;
    f[k] = k === "creatorRequestIds" || k === "competitors" ? form.getAll(k).map(String) : String(form.get(k));
  }
  return f;
}

/** Only same-site paths, so a crafted form can't redirect elsewhere. */
const safeBack = (v: unknown, fallback = "/businesses") => (typeof v === "string" && /^\/(?!\/)/.test(v) ? v : fallback);
const withError = (back: string, msg: string) => `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}`;

async function attempt(back: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    redirect(e.status === 401 ? "/login" : withError(back, e.message));
  }
}

/** Fetches the Instagram analysis and saves it as a new version of every outcome. */
async function runAnalysis(actor: Actor | null, id: unknown) {
  const { business } = await s.businessDetail(actor, id);
  await s.saveAnalysis(actor, id, await buildReport(business.brand, business.competitors));
}

/** Talking points for one saved run (the latest when run is empty), written by Claude. */
async function writePitch(actor: Actor | null, id: unknown, run: unknown) {
  const o = await s.getOutcomes(actor, id, { run });
  if (!o.run) throw new HttpError(400, "Run an analysis first");
  await s.savePitch(actor, id, o.run, await generatePitch(pitchFacts(s.reportFromOutcomes(o.analysis))));
}

/** Claude proposes competitors from the niche; each is checked on Instagram. Saved as ideas; the rep confirms which to use. */
async function findCompetitors(actor: Actor | null, id: unknown) {
  const input = await s.competitorInputs(actor, id);
  const lookup = async (handle: string) => {
    const r = await fetchAccount(handle);
    return r.ok ? { ok: true as const, name: r.account.name ?? "", followers: r.account.followers_count ?? 0 } : { ok: false as const, error: r.error };
  };
  await s.saveCompetitorIdeas(actor, id, await suggestCompetitors(input, lookup));
}

/** The form was sent from `back` itself (extra params like ?run= allowed); a stale ?error= still needs the redirect to clear it. */
function onPage(referer: string | null, back: string) {
  if (!referer) return false;
  const now = new URL(referer);
  const to = new URL(back, now);
  return now.pathname === to.pathname && !now.searchParams.has("error") && [...to.searchParams].every(([k, v]) => now.searchParams.get(k) === v);
}

export async function mutate(form: FormData) {
  const f = fields(form);
  const back = safeBack(f.back);
  const op = OPS[String(f.op)];
  if (!op) redirect(withError(back, "Unknown action"));
  const actor = await currentActor();
  await attempt(back, () => op(actor, f));
  if (f.op === "business.delete") redirect("/businesses");
  // Already on that page: re-render in place so the scroll position stays (a redirect jumps to the top).
  if (onPage((await headers()).get("referer"), back)) return refresh();
  redirect(back);
}

/** Add a business, run its first analysis, open it. */
export async function addBusiness(form: FormData) {
  const f = fields(form);
  const actor = await currentActor();
  let id = "";
  await attempt("/businesses", async () => {
    id = String((await s.createBusiness(actor, f))._id);
  });
  await attempt(`/businesses/${id}`, () => runAnalysis(actor, id));
  redirect(`/businesses/${id}?tab=outcomes`);
}

export async function login(form: FormData) {
  await connectDb();
  let session: Awaited<ReturnType<typeof s.login>> | undefined;
  await attempt("/login", async () => {
    session = await s.login(form.get("email"), form.get("password"), requestMeta(await headers()));
  });
  if (!session) redirect("/login");
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production", // production must be served over HTTPS
    path: "/",
    expires: session.expiresAt,
  });
  redirect("/businesses");
}

export async function logout() {
  const jar = await cookies();
  await attempt("/businesses", async () => s.logout(await currentActor(), jar.get(SESSION_COOKIE)?.value));
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
