import { route, requireUser, json, fail } from "@/lib/server/http";
import { Backup, Group, GroupEntry, Membership, User } from "@/lib/server/models";
import { endSession } from "@/lib/server/session";

export const GET = route(async () => {
  const id = await requireUser();
  const user = await User.findById(id).select("name email keyBundle").lean();
  if (!user) {
    await endSession();
    throw fail(401, "Sign in to continue");
  }
  return json({ user: { id, name: user.name, email: user.email, hasKeys: !!user.keyBundle } });
});

/**
 * Delete account (DPDP right to erasure). Refused while the user owns a group that still has
 * other members, so nobody else's shared history disappears without warning.
 */
export const DELETE = route(async () => {
  const id = await requireUser();
  const owned = await Membership.find({ userId: id, role: "owner" }).select("groupId").lean();
  const ownedIds = owned.map((m) => m.groupId);
  const othersInOwned = await Membership.exists({ groupId: { $in: ownedIds }, userId: { $ne: id }, removedAt: null });
  if (othersInOwned) throw fail(409, "Delete your groups that still have other members first, or ask them to leave.");

  await GroupEntry.deleteMany({ groupId: { $in: ownedIds } });
  await Membership.deleteMany({ groupId: { $in: ownedIds } });
  await Group.deleteMany({ _id: { $in: ownedIds } });
  // In other people's groups, keep the row as "former member" so their history still adds up.
  await Membership.updateMany({ userId: id }, { $set: { removedAt: new Date(), wrappedKey: null } });
  await Backup.deleteOne({ userId: id });
  await User.deleteOne({ _id: id });
  await endSession();
  return json({ ok: true });
});
