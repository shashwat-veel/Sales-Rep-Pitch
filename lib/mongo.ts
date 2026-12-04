import mongoose from "mongoose";

const g = globalThis as unknown as { mongo?: Promise<typeof mongoose> };

/** One shared connection per server process (survives dev hot reloads). */
export function connectDb(uri = process.env.MONGODB_URI): Promise<typeof mongoose> {
  if (g.mongo) return g.mongo;
  if (!uri) throw new Error("Set MONGODB_URI in .env.local");
  g.mongo = mongoose.connect(uri).catch((e) => {
    g.mongo = undefined; // let the next request retry
    throw e;
  });
  return g.mongo;
}
