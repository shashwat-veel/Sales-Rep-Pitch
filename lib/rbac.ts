import { isValidObjectId, type Model, type Types } from "mongoose";
import { ActivityLog, type Role } from "./models.ts";

/** The signed-in user making a request, plus where it came from (for the audit trail). */
export type Actor = { id: string; name: string; email: string; role: Role; ip?: string | null; userAgent?: string | null };

export type Id = Types.ObjectId | string;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function requireAuth(actor: Actor | null): Actor {
  if (!actor) throw new HttpError(401, "Sign in first");
  return actor;
}

export function requireRole(actor: Actor | null, role: Role): Actor {
  const a = requireAuth(actor);
  if (a.role !== role) throw new HttpError(403, "Not allowed");
  return a;
}

export const isAdmin = (a: Actor) => a.role === "super_admin";

/**
 * Filter every business query goes through: members see only their own live records,
 * the super admin sees everything, soft-deleted included.
 */
export function scope(actor: Actor): Record<string, unknown> {
  return isAdmin(actor) ? {} : { ownerId: actor.id, deletedAt: null };
}

/** A record the actor may see, else 404, so a member can't tell whether another member's record exists. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getOwned<T>(M: Model<T>, actor: Actor, id: unknown, notFound = "Not found"): Promise<any> {
  if (!isValidObjectId(id)) throw new HttpError(404, notFound);
  const doc = await M.findOne({ _id: id, ...scope(actor) });
  if (!doc) throw new HttpError(404, notFound);
  return doc;
}

type Entry = {
  action: string;
  entityType: string;
  entityId?: Id | null;
  businessId?: Id | null;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};

/** The one place activity is written. Every mutating service calls it exactly once. */
export async function recordActivity(actor: Actor, e: Entry) {
  await ActivityLog.create({
    userId: actor.id,
    userRole: actor.role,
    ip: actor.ip ?? null,
    userAgent: actor.userAgent ?? null,
    entityId: null,
    businessId: null,
    before: null,
    after: null,
    ...e,
  });
}

/** Only the fields whose value changed, as { before, after }. */
export function diff(doc: Record<string, unknown>, patch: Record<string, unknown>) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || JSON.stringify(doc[k]) === JSON.stringify(v)) continue;
    before[k] = doc[k];
    after[k] = v;
  }
  return { before, after, changed: Object.keys(after).length > 0 };
}
