import { route, requireUser, requireGroupMember, json } from "@/lib/server/http";
import { Group, GroupEntry, Membership, User } from "@/lib/server/models";

type P = { id: string };

export const GET = route<P>(async (_req, { params }) => {
  const { id } = await params;
  const userId = await requireUser();
  const me = await requireGroupMember(id, userId);
  const group = await Group.findById(id).lean();
  const memberships = await Membership.find({ groupId: id }).lean();
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) } })
    .select("name email keyBundle.publicKey")
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));

  return json({
    group: { id, name: group!.name, ownerId: String(group!.ownerId) },
    myRole: me.role,
    myWrappedKey: me.wrappedKey,
    members: memberships.map((m) => {
      const u = byId.get(String(m.userId));
      const active = !m.removedAt;
      return {
        userId: String(m.userId),
        name: u?.name ?? "Deleted user",
        // Former members keep their name in history but not their contact details.
        email: active ? u?.email : undefined,
        role: m.role,
        removedAt: m.removedAt,
        needsKey: active && !m.wrappedKey,
        publicKey: active ? (u?.keyBundle as { publicKey?: JsonWebKey } | null)?.publicKey : undefined,
      };
    }),
  });
});

export const DELETE = route<P>(async (_req, { params }) => {
  const { id } = await params;
  const userId = await requireUser();
  await requireGroupMember(id, userId, "owner");
  await GroupEntry.deleteMany({ groupId: id });
  await Membership.deleteMany({ groupId: id });
  await Group.deleteOne({ _id: id });
  return json({ ok: true });
});
