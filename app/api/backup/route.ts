import { route, requireUser, readBody, json, rateLimit } from "@/lib/server/http";
import { backupSchema } from "@/lib/server/schemas";
import { Backup } from "@/lib/server/models";

// One encrypted ledger blob per user, used by sync. The server never sees its contents.
// Writes are compare-and-swap on `rev`, so a device that hasn't merged the latest copy can't overwrite it.

export const GET = route(async (req) => {
  const userId = await requireUser();
  // ?rev: just the version number, so an idle device can check for changes without downloading the blob.
  if (new URL(req.url).searchParams.has("rev")) {
    const r = await Backup.findOne({ userId }, { rev: 1 }).lean();
    return json({ rev: r ? (r.rev ?? 0) : null });
  }
  const b = await Backup.findOne({ userId }).lean();
  return json({ backup: b ? { data: b.data, updatedAt: b.updatedAt, rev: b.rev ?? 0 } : null });
});

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

export const PUT = route(async (req) => {
  const userId = await requireUser();
  await rateLimit(`backup:${userId}`, 120, 60 * 60);
  const { data, baseRev } = await readBody(req, backupSchema);
  const base = baseRev ?? 0;
  // Documents from before sync have no rev field; they count as rev 0.
  const filter = { userId, $or: [{ rev: base }, ...(base === 0 ? [{ rev: { $exists: false } }] : [])] };

  let saved = null;
  try {
    // Upsert only for a first upload; if a document already exists with another rev, the insert
    // hits the unique userId index, which is the same "someone else wrote first" answer.
    saved = await Backup.findOneAndUpdate(filter, { $set: { data }, $inc: { rev: 1 } }, { new: true, upsert: base === 0 });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
  if (saved) return json({ rev: saved.rev, updatedAt: saved.updatedAt });

  const current = await Backup.findOne({ userId }, { rev: 1 }).lean();
  const message = baseRev === undefined ? "This tab is out of date. Refresh the page to keep syncing." : "Your ledger changed on another device";
  return json({ message, rev: current?.rev ?? 0 }, { status: 409 });
});

export const DELETE = route(async () => {
  const userId = await requireUser();
  await Backup.deleteOne({ userId });
  return json({ ok: true });
});
