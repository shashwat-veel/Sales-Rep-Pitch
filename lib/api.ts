import { connectDb } from "./mongo.ts";
import { HttpError, type Actor } from "./rbac.ts";
import * as s from "./services.ts";

export const SESSION_COOKIE = "session";

type Ctx = { actor: Actor | null; p: Record<string, string>; body: Record<string, unknown>; q: Record<string, string>; token?: string };
type Handler = (c: Ctx) => Promise<unknown>;

// [method, path, handler]. `:name` segments become c.p.name.
const ROUTES: [string, string, Handler][] = [
  ["POST", "/api/auth/logout", async (c) => s.logout(c.actor, c.token)],

  ["GET", "/api/users", async (c) => s.listUsers(c.actor)],
  ["POST", "/api/users", async (c) => s.createUser(c.actor, c.body)],
  ["PATCH", "/api/users/:id", async (c) => s.updateUser(c.actor, c.p.id, c.body)],
  ["GET", "/api/users/:id/overview", async (c) => s.memberOverview(c.actor, c.p.id)],
  ["GET", "/api/activity", async (c) => s.listActivity(c.actor, c.q)],
  ["GET", "/api/dashboard", async (c) => s.dashboard(c.actor, c.q)],
  ["GET", "/api/leads", async (c) => s.listLeads(c.actor, c.q)],

  ["GET", "/api/businesses", async (c) => s.listBusinesses(c.actor, c.q)],
  ["POST", "/api/businesses", async (c) => s.createBusiness(c.actor, c.body)],
  ["GET", "/api/businesses/:id", async (c) => s.businessDetail(c.actor, c.p.id)],
  ["PATCH", "/api/businesses/:id", async (c) => s.updateBusiness(c.actor, c.p.id, c.body)],
  ["DELETE", "/api/businesses/:id", async (c) => s.deleteBusiness(c.actor, c.p.id)],
  ["POST", "/api/businesses/:id/status", async (c) => s.changeStatus(c.actor, c.p.id, c.body)],
  ["GET", "/api/businesses/:id/outcomes", async (c) => s.getOutcomes(c.actor, c.p.id, c.q)],
  ["POST", "/api/businesses/:id/brand-profile", async (c) => s.saveBrandProfile(c.actor, c.p.id, c.body)],
  ["POST", "/api/businesses/:id/meetings", async (c) => s.createMeeting(c.actor, c.p.id, c.body)],
  ["POST", "/api/businesses/:id/creators", async (c) => s.addCreator(c.actor, c.p.id, c.body)],
  ["POST", "/api/businesses/:id/submit", async (c) => s.submitToDataTeam(c.actor, c.p.id)],
  ["POST", "/api/businesses/:id/proposals", async (c) => s.createProposal(c.actor, c.p.id, c.body)],
  ["PATCH", "/api/meetings/:id", async (c) => s.updateMeeting(c.actor, c.p.id, c.body)],
  ["DELETE", "/api/meetings/:id", async (c) => s.deleteMeeting(c.actor, c.p.id)],

  ["PATCH", "/api/creators/:id", async (c) => s.setCreatorStatus(c.actor, c.p.id, c.body.status)],
  ["DELETE", "/api/creators/:id", async (c) => s.removeCreator(c.actor, c.p.id)],
  ["POST", "/api/creators/:id/outreach", async (c) => s.logOutreach(c.actor, c.p.id, c.body)],
  ["DELETE", "/api/outreach/:id", async (c) => s.deleteOutreach(c.actor, c.p.id)],

  ["PATCH", "/api/proposals/:id", async (c) => s.updateProposal(c.actor, c.p.id, c.body)],
  ["POST", "/api/proposals/:id/send", async (c) => s.sendProposal(c.actor, c.p.id)],
  ["DELETE", "/api/proposals/:id", async (c) => s.deleteProposal(c.actor, c.p.id)],
];

const compiled = ROUTES.map(([method, path, h]) => ({
  method,
  re: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`),
  h,
}));

export function readCookie(req: Request, name: string) {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m?.[1];
}

export function requestMeta(headers: Headers) {
  return { ip: headers.get("x-forwarded-for")?.split(",")[0].trim() ?? headers.get("x-real-ip"), userAgent: headers.get("user-agent") };
}

function sessionCookie(token: string, expires: Date) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : ""; // production must be served over HTTPS
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure}`;
}

const json = (data: unknown, status = 200) => Response.json(data ?? { ok: true }, { status });

/** Every /api request (except the CSV download) goes through here. Authorization lives in the services. */
export async function dispatch(req: Request): Promise<Response> {
  try {
    await connectDb();
    const url = new URL(req.url);
    const meta = requestMeta(req.headers);
    const body = req.method === "GET" || req.method === "DELETE" ? {} : await req.json().catch(() => ({}));

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      const { token, expiresAt, actor } = await s.login(body.email, body.password, meta);
      const res = json({ id: actor.id, name: actor.name, role: actor.role });
      res.headers.set("Set-Cookie", sessionCookie(token, expiresAt));
      return res;
    }

    for (const r of compiled) {
      const m = r.method === req.method && url.pathname.match(r.re);
      if (!m) continue;
      const token = readCookie(req, SESSION_COOKIE);
      const actor = await s.actorFromToken(token, meta);
      const out = await r.h({ actor, token, p: m.groups ?? {}, body, q: Object.fromEntries(url.searchParams) });
      const res = json(out);
      if (url.pathname === "/api/auth/logout") res.headers.set("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0`);
      return res;
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Server error" }, 500);
  }
}
