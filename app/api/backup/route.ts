import { route, requireUser, readBody, json } from "@/lib/server/http";
import { backupSchema } from "@/lib/server/schemas";
import { Backup } from "@/lib/server/models";

export const GET = route(async () => {
  const userId = await requireUser();
  const b = await Backup.findOne({ userId }).lean();
  return json({ backup: b ? { data: b.data, updatedAt: b.updatedAt } : null });
});

export const PUT = route(async (req) => {
  const userId = await requireUser();
  const { data } = await readBody(req, backupSchema);
  const b = await Backup.findOneAndUpdate({ userId }, { $set: { data } }, { upsert: true, new: true });
  return json({ updatedAt: b.updatedAt });
});

export const DELETE = route(async () => {
  const userId = await requireUser();
  await Backup.deleteOne({ userId });
  return json({ ok: true });
});
