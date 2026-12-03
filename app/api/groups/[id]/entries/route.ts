import { route, requireUser, requireGroupMember, readBody, json } from "@/lib/server/http";
import { entrySchema } from "@/lib/server/schemas";
import { GroupEntry } from "@/lib/server/models";

const MAX_ENTRIES = 5000; // balances are computed on the device, so all entries are sent

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  const userId = await requireUser();
  await requireGroupMember(id, userId);
  const entries = await GroupEntry.find({ groupId: id }).sort({ createdAt: 1 }).limit(MAX_ENTRIES).lean();
  return json({
    entries: entries.map((e) => ({
      id: String(e._id),
      authorId: String(e.authorId),
      data: e.data,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    })),
  });
});

export const POST = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  const userId = await requireUser();
  await requireGroupMember(id, userId);
  const { data } = await readBody(req, entrySchema);
  const e = await GroupEntry.create({ groupId: id, authorId: userId, data });
  return json({ id: String(e._id) });
});
