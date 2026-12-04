// Read-only replica of Zeus dev creators into Mongo (collection `zeus_creators`).
// SELECT-only — the PG session is forced read-only and we never write to Zeus.
// PII (phone, DOB, gender) is deliberately left out; we only copy fields useful for creator matching.
// Run: npm run sync:creators   (needs VPN, ZEUS_DATABASE_URL and MONGODB_URI in .env.local)
import { Client } from "pg";
import mongoose from "mongoose";
import { connectDb } from "../lib/mongo.ts";

const url = process.env.ZEUS_DATABASE_URL;
if (!url) throw new Error("Set ZEUS_DATABASE_URL in .env.local (VPN required)");

// Drop sslmode from the URL so our explicit ssl config (below) is the one that applies.
const connectionString = url.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]+$/g, "");
const pg = new Client({
  connectionString,
  options: "-c default_transaction_read_only=on", // server-side guard: the whole session rejects writes
  ssl: { rejectUnauthorized: false }, // RDS uses TLS; encrypt without pinning its CA (same as psql sslmode=require)
  statement_timeout: 60_000,
  connectionTimeoutMillis: 15_000, // fail fast instead of hanging if the VPN route drops
});
await pg.connect();

// Defense in depth: refuse to run if the session isn't actually read-only.
const ro = await pg.query("SHOW default_transaction_read_only");
if (ro.rows[0].default_transaction_read_only !== "on") throw new Error("Refusing to run: Zeus session is not read-only");

// Only live creators that actually have a social handle (the rest are empty persona rows).
const { rows } = await pg.query(`
  SELECT "Id", "UserId", "FullName", "SocialHandle", "Country", "CreatorType", "CreatorTier",
         "ROAS", "RoiRange", "IsOpenToCollaborateWithProductOrCoupon", "OnboardingStatus",
         "IsVisibleToEnterprise", "AvatarKey", "IntroText", "VerifiedAt", "AccountVerifiedAt",
         "CreatedAt", "ModifiedAt"
  FROM cer."UserCreatorPersonas"
  WHERE "DeletedAt" IS NULL AND "SocialHandle" IS NOT NULL AND "SocialHandle" <> ''
`);
await pg.end();

await connectDb();
const col = mongoose.connection.collection("zeus_creators");
const ops = rows.map((r) => ({
  updateOne: {
    filter: { _id: r.Id },
    update: {
      $set: {
        userId: r.UserId,
        fullName: r.FullName,
        handle: String(r.SocialHandle).replace(/^@/, "").toLowerCase(),
        country: r.Country,
        creatorType: r.CreatorType,
        creatorTier: r.CreatorTier,
        roas: r.ROAS,
        roiRange: r.RoiRange,
        openToCollab: r.IsOpenToCollaborateWithProductOrCoupon,
        onboardingStatus: r.OnboardingStatus,
        visibleToEnterprise: r.IsVisibleToEnterprise,
        avatarKey: r.AvatarKey,
        introText: r.IntroText,
        verifiedAt: r.VerifiedAt,
        accountVerifiedAt: r.AccountVerifiedAt,
        sourceCreatedAt: r.CreatedAt,
        sourceModifiedAt: r.ModifiedAt,
        syncedAt: new Date(),
      },
    },
    upsert: true,
  },
}));
if (ops.length) await col.bulkWrite(ops, { ordered: false });
await col.createIndex({ handle: 1 });
console.log(`Synced ${ops.length} creators into zeus_creators.`);
await mongoose.disconnect();
