import { route, requireUser, requireGroupMember, readBody, json, fail } from "@/lib/server/http";
import { entrySchema } from "@/lib/server/schemas";
import { GroupEntry, isObjectId } from "@/lib/server/models";

type P = { id: string; entryId: string };

// Only the entry's author or the group owner may change or delete it.
async function loadEditable(id: string, entryId: string) {
  const userId = await requireUser();
  const me = await requireGroupMember(id, userId);
  if (!isObjectId(entryId)) throw fail(404, "Entry not found");
  const entry = await GroupEntry.findOne({ _id: entryId, groupId: id });
  if (!entry) throw fail(404, "Entry not found");
  if (String(entry.authorId) !== userId && me.role !== "owner") {
    throw fail(403, "Only the person who added this, or the group owner, can change it");
  }
  return entry;
}

export const PUT = route<P>(async (req, { params }) => {
  const { id, entryId } = await params;
  const entry = await loadEditable(id, entryId);
  const { data } = await readBody(req, entrySchema);
  entry.data = data;
  await entry.save();
  return json({ ok: true });
});

export const DELETE = route<P>(async (_req, { params }) => {
  const { id, entryId } = await params;
  const entry = await loadEditable(id, entryId);
  await entry.deleteOne();
  return json({ ok: true });
});
