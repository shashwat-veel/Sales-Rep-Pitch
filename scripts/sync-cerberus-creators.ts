// Read-only replica of Cerberus soft creators (SoftUserDetails) into Mongo (collection `cerberus_creators`).
// This is the real creator pool for matching: it has handle, followers, engagement, and the MostUsedHashtags /
// MostUsedMentions niche signals. SELECT-only — the PG session is forced read-only; we never write to Cerberus.
// PII (DOB, age, email) is deliberately left out.
// Run: npm run sync:cerberus   (needs VPN, CERBERUS_DATABASE_URL (or ZEUS_DATABASE_URL) and MONGODB_URI)
import { Client } from "pg";
import mongoose from "mongoose";
import { connectDb } from "../lib/mongo.ts";

// Cerberus shares the dev RDS; its tables live in the `cer` schema (override with CERBERUS_SCHEMA if not).
const url = process.env.CERBERUS_DATABASE_URL || process.env.ZEUS_DATABASE_URL;
if (!url) throw new Error("Set CERBERUS_DATABASE_URL (or ZEUS_DATABASE_URL) in .env.local (VPN required)");
const schema = process.env.CERBERUS_SCHEMA || "cer";
if (!/^[a-z_][a-z0-9_]*$/i.test(schema)) throw new Error("CERBERUS_SCHEMA must be a plain identifier"); // it's interpolated into SQL

const connectionString = url.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]+$/g, "");
const pg = new Client({
  connectionString,
  options: "-c default_transaction_read_only=on", // server-side guard: the whole session rejects writes
  ssl: { rejectUnauthorized: false },
  statement_timeout: 120_000,
  connectionTimeoutMillis: 15_000,
});
await pg.connect();

const ro = await pg.query("SHOW default_transaction_read_only");
if (ro.rows[0].default_transaction_read_only !== "on") throw new Error("Refusing to run: Cerberus session is not read-only");

// Fail clearly if the schema/table isn't where we expect, instead of a confusing SQL error.
const exists = await pg.query(`SELECT to_regclass($1) AS t`, [`${schema}."SoftUserDetails"`]);
if (!exists.rows[0].t) {
  await pg.end();
  throw new Error(`${schema}."SoftUserDetails" not found. Set CERBERUS_DATABASE_URL / CERBERUS_SCHEMA to the Cerberus database.`);
}

const { rows } = await pg.query(`
  SELECT s."Id", s."SocialHandle", s."FollowerCount", s."EngagementRate", s."MostUsedHashtags",
         s."MostUsedMentions", s."PlatformType", s."ConsistencyScore", s."PostFrequency",
         s."OriginalAvatarUrl", s."OnboardedAt", s."CreatedAt", s."ModifiedAt", p."FullName"
  FROM ${schema}."SoftUserDetails" s
  LEFT JOIN ${schema}."UserCreatorPersonas" p ON p."Id" = s."UserCreatorPersonaId"
  WHERE s."DeletedAt" IS NULL AND s."SocialHandle" IS NOT NULL AND s."SocialHandle" <> ''
`);
await pg.end();

const lower = (xs: unknown) => (Array.isArray(xs) ? xs.map((x) => String(x).replace(/^[#@]/, "").toLowerCase()).filter(Boolean) : []);

await connectDb();
const col = mongoose.connection.collection("cerberus_creators");
const ops = rows.map((r) => ({
  updateOne: {
    filter: { _id: r.Id },
    update: {
      $set: {
        handle: String(r.SocialHandle).replace(/^@/, "").toLowerCase(),
        fullName: r.FullName ?? null,
        followers: r.FollowerCount == null ? null : Number(r.FollowerCount),
        engagementRate: r.EngagementRate ?? null, // Cerberus stores a fraction or percent depending on source; keep as-is
        hashtags: lower(r.MostUsedHashtags),
        mentions: lower(r.MostUsedMentions),
        platformType: r.PlatformType ?? null,
        consistencyScore: r.ConsistencyScore ?? null,
        postFrequency: r.PostFrequency ?? null,
        avatarUrl: r.OriginalAvatarUrl ?? null,
        onboardedAt: r.OnboardedAt,
        sourceCreatedAt: r.CreatedAt,
        sourceModifiedAt: r.ModifiedAt,
        syncedAt: new Date(),
      },
    },
    upsert: true,
  },
}));
// ~190k rows: write in chunks rather than one giant bulkWrite.
for (let i = 0; i < ops.length; i += 5000) {
  await col.bulkWrite(ops.slice(i, i + 5000), { ordered: false });
}
await col.createIndex({ handle: 1 });
await col.createIndex({ hashtags: 1 }); // for niche matching
console.log(`Synced ${ops.length} Cerberus creators into cerberus_creators.`);
await mongoose.disconnect();
