import { route, requireUser, readBody, json } from "@/lib/server/http";
import { createGroupSchema } from "@/lib/server/schemas";
import { Group, Membership } from "@/lib/server/models";

// Lists the caller's active groups with their own wrapped copy of each group key.
export const GET = route(async () => {
  const userId = await requireUser();
  const memberships = await Membership.find({ userId, removedAt: null }).lean();
  const groups = await Group.find({ _id: { $in: memberships.map((m) => m.groupId) } }).lean();
  const byId = new Map(groups.map((g) => [String(g._id), g]));
  return json({
    groups: memberships
      .filter((m) => byId.has(String(m.groupId)))
      .map((m) => {
        const g = byId.get(String(m.groupId))!;
        return { id: String(g._id), name: g.name, role: m.role, wrappedKey: m.wrappedKey, createdAt: g.createdAt };
      }),
  });
});

export const POST = route(async (req) => {
  const userId = await requireUser();
  const { name, wrappedKey } = await readBody(req, createGroupSchema);
  const group = await Group.create({ name, ownerId: userId });
  await Membership.create({ groupId: group._id, userId, role: "owner", wrappedKey });
  return json({ id: String(group._id) });
});
