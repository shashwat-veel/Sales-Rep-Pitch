import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requestMeta, SESSION_COOKIE } from "./api.ts";
import { connectDb } from "./mongo.ts";
import type { Actor } from "./rbac.ts";
import { actorFromToken } from "./services.ts";

/** Signed-in user for pages and Server Actions (Next only; API routes read the cookie in lib/api.ts). */
export async function currentActor(): Promise<Actor | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value; // request data first, so Next never prerenders this
  if (!token) return null;
  await connection(); // the session check reads the current time, which must not run during a prefetch
  await connectDb();
  return actorFromToken(token, requestMeta(await headers()));
}

export async function pageActor(): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  return actor;
}

export async function pageAdmin(): Promise<Actor> {
  const actor = await pageActor();
  if (actor.role !== "super_admin") redirect("/");
  return actor;
}
