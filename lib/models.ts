import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { BUSINESS_STATUSES } from "./pipeline.ts";

const { ObjectId, Mixed } = Schema.Types;

export const ROLES = ["super_admin", "member"] as const;
export const CREATOR_STATUSES = ["requested", "with_data_team", "added", "contacted", "interested", "confirmed"] as const;
export const OUTREACH_CHANNELS = ["email", "instagram_dm", "phone", "other"] as const;
export const PROPOSAL_STATUSES = ["draft", "sent"] as const;

export type Role = (typeof ROLES)[number];

// Reuse compiled models across dev hot reloads.
function model<S extends Schema>(name: string, schema: S, collection: string) {
  return (mongoose.models[name] ?? mongoose.model(name, schema, collection)) as Model<InferSchemaType<S>>;
}

// Fields every business record has: an owner, timestamps (via the schema option) and a soft delete.
const owned = {
  ownerId: { type: ObjectId, ref: "User", required: true, index: true },
  deletedAt: { type: Date, default: null },
};

export const User = model(
  "User",
  new Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      passwordHash: { type: String, required: true },
      role: { type: String, enum: ROLES, required: true },
      status: { type: String, enum: ["active", "disabled"], default: "active" },
      lastLoginAt: { type: Date, default: null },
    },
    { timestamps: true },
  ),
  "users",
);

export const Session = model(
  "Session",
  new Schema({
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    expiresAt: { type: Date, required: true, expires: 0 }, // MongoDB TTL removes expired sessions
  }),
  "sessions",
);

export const Business = model(
  "Business",
  new Schema(
    {
      ...owned,
      brand: { type: String, required: true }, // Instagram handle
      name: { type: String, default: "" },
      website: { type: String, default: "" },
      niche: { type: String, default: "" },
      competitors: { type: [String], default: [] },
      status: { type: String, enum: BUSINESS_STATUSES, default: "new", index: true },
      notes: { type: String, default: "" },
      // Kept in step with meeting_notes by the meeting services, so the list can filter and sort without joins.
      meetingCount: { type: Number, default: 0 },
      nextFollowUpDate: { type: Date, default: null },
      analysisRuns: { type: Number, default: 0 },
    },
    { timestamps: true },
  )
    .index({ ownerId: 1, updatedAt: -1 })
    .index({ createdAt: -1 }),
  "businesses",
);

/**
 * Everything the tool generates for a business, versioned: a re-run or edit adds a version, never overwrites.
 * kind: brand_profile | what_works | competitor (subject = handle) | creator_suggestions | report.
 * run: the analysis run that produced it (null for a manual brand-profile edit).
 */
export const OUTCOME_KINDS = ["brand_profile", "brand_toolkit", "what_works", "competitor", "creator_suggestions", "report", "pitch_summary", "pitch_script", "competitor_suggestions", "creator_recommendations", "post_classification", "company_signals"] as const;
export const AnalysisOutcome = model(
  "AnalysisOutcome",
  new Schema(
    {
      ...owned,
      businessId: { type: ObjectId, ref: "Business", required: true },
      kind: { type: String, enum: OUTCOME_KINDS, required: true },
      subject: { type: String, default: "" },
      version: { type: Number, required: true },
      run: { type: Number, default: null },
      data: { type: Mixed, required: true },
      generatedAt: { type: Date, required: true },
      generatedBy: { type: ObjectId, ref: "User", required: true },
    },
    { timestamps: true },
  )
    .index({ businessId: 1, kind: 1, subject: 1, version: -1 }, { unique: true })
    .index({ businessId: 1, run: -1 }),
  "analysis_outcomes",
);

export const BusinessStatusHistory = model(
  "BusinessStatusHistory",
  new Schema({
    businessId: { type: ObjectId, ref: "Business", required: true },
    ownerId: { type: ObjectId, ref: "User", required: true, index: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    note: { type: String, default: "" },
    changedBy: { type: ObjectId, ref: "User", required: true },
    changedAt: { type: Date, default: Date.now },
  }).index({ businessId: 1, changedAt: -1 }),
  "business_status_history",
);

const actionItem = new Schema(
  {
    text: { type: String, required: true },
    assignee: { type: String, default: "" },
    dueDate: { type: Date, default: null },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);
export const MeetingNote = model(
  "MeetingNote",
  new Schema(
    {
      ...owned,
      businessId: { type: ObjectId, ref: "Business", required: true },
      meetingDate: { type: Date, required: true },
      attendees: { type: [String], default: [] },
      summary: { type: String, default: "" }, // markdown, shown as plain text
      decisions: { type: String, default: "" },
      actionItems: { type: [actionItem], default: [] },
      nextFollowUpDate: { type: Date, default: null },
      recordingLink: { type: String, default: "" }, // e.g. Fathom recording/minutes URL
      recapEmail: { type: String, default: "" }, // AI-drafted post-meeting email
      createdBy: { type: ObjectId, ref: "User", required: true },
      edits: {
        type: [new Schema({ editedBy: { type: ObjectId, ref: "User" }, editedAt: Date, changes: Mixed }, { _id: false })],
        default: [],
      },
    },
    { timestamps: true },
  ).index({ businessId: 1, meetingDate: -1 }),
  "meeting_notes",
);

export const CreatorRequest = model(
  "CreatorRequest",
  new Schema(
    {
      ...owned,
      businessId: { type: ObjectId, ref: "Business", required: true, index: true },
      handle: { type: String, required: true },
      status: { type: String, enum: CREATOR_STATUSES, default: "requested" },
    },
    { timestamps: true },
  ),
  "creator_requests",
);

export const Outreach = model(
  "Outreach",
  new Schema(
    {
      ...owned,
      businessId: { type: ObjectId, ref: "Business", required: true, index: true },
      creatorRequestId: { type: ObjectId, ref: "CreatorRequest", required: true, index: true },
      channel: { type: String, enum: OUTREACH_CHANNELS, required: true },
      note: { type: String, default: "" },
    },
    { timestamps: true },
  ),
  "outreach",
);

export const Proposal = model(
  "Proposal",
  new Schema(
    {
      ...owned,
      businessId: { type: ObjectId, ref: "Business", required: true, index: true },
      title: { type: String, required: true },
      notes: { type: String, default: "" },
      creatorRequestIds: [{ type: ObjectId, ref: "CreatorRequest" }],
      status: { type: String, enum: PROPOSAL_STATUSES, default: "draft" },
      sentAt: { type: Date, default: null },
    },
    { timestamps: true },
  ),
  "proposals",
);

const activitySchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    userRole: { type: String, enum: ROLES, required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: ObjectId, default: null },
    businessId: { type: ObjectId, default: null, index: true }, // lets a business page show its whole timeline
    summary: { type: String, required: true },
    before: { type: Mixed, default: null },
    after: { type: Mixed, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
activitySchema.index({ userId: 1, createdAt: -1 });
activitySchema.index({ entityType: 1, entityId: 1 });
// Append-only: any update or delete through Mongoose throws.
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  activitySchema.pre(op, () => {
    throw new Error("activity_logs is append-only");
  });
}
export const ActivityLog = model("ActivityLog", activitySchema, "activity_logs");

export const BUSINESS_MODELS = { Business, AnalysisOutcome, BusinessStatusHistory, MeetingNote, CreatorRequest, Outreach, Proposal };
