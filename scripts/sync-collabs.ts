// Read-only: count each creator's past Veel collaborations (Zeus BusinessCreatorCollaborations) and stamp
// `collabCount` onto the matching creator in the Mongo replica (cerberus_creators), by handle.
// SELECT-only on both DBs; never writes to Zeus or Cerberus.
// Run: npm run sync:collabs   (needs VPN, ZEUS_DATABASE_URL, CERBERUS_DATABASE_URL, MONGODB_URI; run after sync:cerberus)
import { Client } from "pg";
import mongoose from "mongoose";
import { connectDb } from "../lib/mongo.ts";

function roClient(url: string) {
  const cs = url.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]+$/g, "");
  return new Client({
    connectionString: cs,
    options: "-c default_transaction_read_only=on",
    ssl: { rejectUnauthorized: false },
    statement_timeout: 120_000,
    connectionTimeoutMillis: 15_000,
  });
}

const zeusUrl = process.env.ZEUS_DATABASE_URL;
const cerUrl = process.env.CERBERUS_DATABASE_URL || process.env.ZEUS_DATABASE_URL;
if (!zeusUrl || !cerUrl) throw new Error("Set ZEUS_DATABASE_URL and CERBERUS_DATABASE_URL in .env.local (VPN required)");
const cerSchema = process.env.CERBERUS_SCHEMA || "public";
if (!/^[a-z_][a-z0-9_]*$/i.test(cerSchema)) throw new Error("CERBERUS_SCHEMA must be a plain identifier");

// 1. Collab counts per creator (Zeus).
const zeus = roClient(zeusUrl);
await zeus.connect();
const collabs = await zeus.query(
  `SELECT "CreatorId" AS id, count(*)::int AS n FROM public."BusinessCreatorCollaborations" WHERE "DeletedAt" IS NULL GROUP BY "CreatorId"`,
);
await zeus.end();
const countByCreator = new Map<string, number>(collabs.rows.map((r) => [r.id, r.n]));

// 2. Persona id -> handle (Cerberus). CreatorId is expected to be the UserCreatorPersonaId.
const cer = roClient(cerUrl);
await cer.connect();
const souls = await cer.query(
  `SELECT "UserCreatorPersonaId" AS pid, "SocialHandle" AS h FROM ${cerSchema}."SoftUserDetails"
   WHERE "DeletedAt" IS NULL AND "SocialHandle" IS NOT NULL AND "SocialHandle" <> ''`,
);
await cer.end();
const handleByPersona = new Map<string, string>(souls.rows.map((r) => [r.pid, String(r.h).replace(/^@/, "").toLowerCase()]));

// 3. Collab count per handle.
const byHandle = new Map<string, number>();
let matched = 0;
for (const [cid, n] of countByCreator) {
  const h = handleByPersona.get(cid);
  if (!h) continue;
  matched++;
  byHandle.set(h, (byHandle.get(h) ?? 0) + n);
}
console.log(`Collab creators: ${countByCreator.size}; mapped to a handle: ${matched}.`);
if (countByCreator.size > 0 && matched === 0) {
  throw new Error("No collab CreatorId matched a persona — CreatorId is probably not UserCreatorPersonaId. Check the join key.");
}

// 4. Stamp collabCount onto the replica.
await connectDb();
const col = mongoose.connection.collection("cerberus_creators");
const ops = [...byHandle].map(([handle, collabCount]) => ({ updateMany: { filter: { handle }, update: { $set: { collabCount } } } }));
for (let i = 0; i < ops.length; i += 5000) await col.bulkWrite(ops.slice(i, i + 5000), { ordered: false });
await col.createIndex({ collabCount: -1 });
console.log(`Set collabCount on ${byHandle.size} handles.`);
await mongoose.disconnect();
