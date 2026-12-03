import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { connectDB } from "./db";
import { sessionUserId } from "./session";
import { Membership, RateLimit, isObjectId } from "./models";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string) => new HttpError(status, message);

type Ctx<P> = { params: Promise<P> };

/**
 * Wraps every route: connects to the DB, blocks cross-site writes, turns thrown
 * HttpErrors and Zod errors into JSON, and hides unexpected errors from clients.
 */
export function route<P = Record<string, string>>(handler: (req: Request, ctx: Ctx<P>) => Promise<Response>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      if (req.method !== "GET" && !sameOrigin(req)) throw fail(403, "Cross-site request blocked");
      await connectDB();
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json({ message: err.message }, { status: err.status });
      if (err instanceof ZodError) {
        return NextResponse.json({ message: err.issues[0]?.message ?? "Invalid request" }, { status: 400 });
      }
      console.error(`${req.method} ${new URL(req.url).pathname} failed:`, err);
      return NextResponse.json({ message: "Something went wrong on our side. Try again." }, { status: 500 });
    }
  };
}

/**
 * CSRF defence for cookie auth (on top of SameSite=Lax): browsers send Origin on every
 * cross-site write, and Sec-Fetch-Site on all modern ones. Requests with neither come from
 * non-browser clients, which can't ride a victim's cookies.
 */
function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host || origin === process.env.APP_ORIGIN;
  } catch {
    return false; // e.g. Origin: null from sandboxed frames
  }
}

/** Client IP as seen by the platform proxy (Vercel sets x-forwarded-for). */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/**
 * Fixed-window limiter stored in Mongo, so it holds across serverless instances.
 * Throws 429 once `limit` hits happen within `windowSeconds` for the same key.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000));
  const doc = await RateLimit.findOneAndUpdate(
    { key: `${key}:${windowStart}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((windowStart + 1) * windowSeconds * 1000) } },
    { upsert: true, new: true },
  );
  if (doc.count > limit) {
    const retry = Math.ceil(((windowStart + 1) * windowSeconds * 1000 - now) / 60000);
    throw fail(429, `Too many attempts. Try again in ${retry} minute${retry === 1 ? "" : "s"}.`);
  }
}

export async function readBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw fail(400, "Request body must be JSON");
  }
  return schema.parse(raw);
}

export async function requireUser(): Promise<string> {
  const id = await sessionUserId();
  if (!id) throw fail(401, "Sign in to continue");
  return id;
}

/**
 * The single authorization check for group data. Every group route calls this.
 * Returns the caller's active membership, or 404 (not 403) so group ids can't be probed.
 */
export async function requireGroupMember(groupId: string, userId: string, role?: "owner") {
  if (!isObjectId(groupId)) throw fail(404, "Group not found");
  const m = await Membership.findOne({ groupId, userId, removedAt: null });
  if (!m) throw fail(404, "Group not found");
  if (role === "owner" && m.role !== "owner") throw fail(403, "Only the group owner can do this");
  return m;
}

export const json = NextResponse.json;
