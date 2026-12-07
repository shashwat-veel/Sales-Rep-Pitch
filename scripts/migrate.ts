// Assign every business record without an owner to the (first) active super admin. Safe to re-run.
// Run: npm run migrate   (Node 24; reads .env.local)
import mongoose from "mongoose";
import { BUSINESS_MODELS, User } from "../lib/models.ts";
import { connectDb } from "../lib/mongo.ts";

await connectDb();
const admin = await User.findOne({ role: "super_admin", status: "active" }).sort({ createdAt: 1 });
if (!admin) {
  console.error("No active super admin: run npm run seed first");
  process.exit(1);
}
await mongoose.connection.syncIndexes();
for (const [name, M] of Object.entries(BUSINESS_MODELS)) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await (M as any).updateMany({ $or: [{ ownerId: { $exists: false } }, { ownerId: null }] }, { $set: { ownerId: admin._id } });
  console.log(`${name.padEnd(22)} ${r.modifiedCount} assigned to ${admin.email}`);
}
// Dec 2026 pipeline: "Creators lined up" became "Research complete"; "Negotiation" was dropped (its businesses go back to
// "Proposal sent", the stage before it). History keeps the old names as a record of what happened.
const businesses = mongoose.connection.collection("businesses"); // raw collection: the old ids are no longer in the schema enum
for (const [from, to] of [["creators_lined_up", "research_complete"], ["negotiation", "proposal_sent"]]) {
  const r = await businesses.updateMany({ status: from }, { $set: { status: to } });
  console.log(`businesses ${from} -> ${to}: ${r.modifiedCount}`);
}
await mongoose.disconnect();
