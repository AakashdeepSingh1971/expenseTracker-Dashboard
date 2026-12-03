import mongoose from "mongoose";

// One shared connection promise per server instance. It survives hot reloads in dev
// and is reused across requests on a warm serverless instance.
const cache = globalThis as unknown as { __mongo?: Promise<typeof mongoose> };

export function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!cache.__mongo) {
    cache.__mongo = mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 }).catch((err) => {
      cache.__mongo = undefined; // allow the next request to retry
      throw err;
    });
  }
  return cache.__mongo;
}
