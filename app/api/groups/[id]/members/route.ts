import { route, requireUser, requireGroupMember, readBody, json, fail } from "@/lib/server/http";
import { addMemberSchema } from "@/lib/server/schemas";
import { Membership, User, isObjectId } from "@/lib/server/models";

// Owner adds a member. The group key arrives already wrapped to the new member's public key.
export const POST = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  const userId = await requireUser();
  await requireGroupMember(id, userId, "owner");
  const body = await readBody(req, addMemberSchema);
  if (!isObjectId(body.userId) || !(await User.exists({ _id: body.userId }))) throw fail(404, "User not found");

  const existing = await Membership.findOne({ groupId: id, userId: body.userId });
  if (existing && !existing.removedAt) throw fail(409, "They're already in this group");
  if (existing) {
    existing.removedAt = null;
    existing.wrappedKey = body.wrappedKey;
    await existing.save();
  } else {
    await Membership.create({ groupId: id, userId: body.userId, role: "member", wrappedKey: body.wrappedKey });
  }
  return json({ ok: true });
});
