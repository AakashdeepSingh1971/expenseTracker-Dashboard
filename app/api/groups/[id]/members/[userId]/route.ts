import { route, requireUser, requireGroupMember, readBody, json, fail } from "@/lib/server/http";
import { reshareSchema } from "@/lib/server/schemas";
import { Membership, isObjectId } from "@/lib/server/models";

type P = { id: string; userId: string };

/**
 * Remove a member (owner) or leave (self). Access is revoked; the group key is not rotated
 * (DECISIONS.md, 2026-12-03). The zero-balance rule is enforced in the app, because the
 * server cannot read amounts.
 */
export const DELETE = route<P>(async (_req, { params }) => {
  const { id, userId: target } = await params;
  const userId = await requireUser();
  const me = await requireGroupMember(id, userId);
  if (!isObjectId(target)) throw fail(404, "Member not found");
  if (target !== userId && me.role !== "owner") throw fail(403, "Only the group owner can remove members");
  if (target === userId && me.role === "owner") throw fail(400, "The owner can't leave. Delete the group instead.");

  const m = await Membership.findOne({ groupId: id, userId: target, removedAt: null });
  if (!m) throw fail(404, "Member not found");
  m.removedAt = new Date();
  m.wrappedKey = null;
  await m.save();
  return json({ ok: true });
});

/** Any active member can re-share the group key with a member who reset their keys. */
export const PUT = route<P>(async (req, { params }) => {
  const { id, userId: target } = await params;
  const userId = await requireUser();
  await requireGroupMember(id, userId);
  const { wrappedKey } = await readBody(req, reshareSchema);
  if (!isObjectId(target)) throw fail(404, "Member not found");
  const m = await Membership.findOne({ groupId: id, userId: target, removedAt: null });
  if (!m) throw fail(404, "Member not found");
  m.wrappedKey = wrappedKey;
  await m.save();
  return json({ ok: true });
});
