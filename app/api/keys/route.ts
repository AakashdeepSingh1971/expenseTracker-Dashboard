import { route, requireUser, readBody, json, fail } from "@/lib/server/http";
import { putKeysSchema } from "@/lib/server/schemas";
import { Backup, Membership, User } from "@/lib/server/models";

export const GET = route(async () => {
  const id = await requireUser();
  const user = await User.findById(id).select("keyBundle").lean();
  return json({ bundle: user?.keyBundle ?? null });
});

export const PUT = route(async (req) => {
  const id = await requireUser();
  const body = await readBody(req, putKeysSchema);
  const user = await User.findById(id);
  if (!user) throw fail(401, "Sign in to continue");
  const current = user.keyBundle as typeof body.bundle | null;

  if (body.mode === "create") {
    if (current) throw fail(409, "Encryption is already set up on this account");
  } else if (body.mode === "update-passphrase") {
    // Only the passphrase wrapping may change; everything else must match what's stored.
    if (!current) throw fail(409, "Set up encryption first");
    const same =
      JSON.stringify(current.publicKey) === JSON.stringify(body.bundle.publicKey) &&
      JSON.stringify(current.wrappedPrivateKey) === JSON.stringify(body.bundle.wrappedPrivateKey) &&
      JSON.stringify(current.recoveryWrapped) === JSON.stringify(body.bundle.recoveryWrapped);
    if (!same) throw fail(400, "Only the passphrase can change in this update");
  } else {
    // Reset: user lost both passphrase and recovery key. Old ciphertext is unreadable,
    // so drop the backup and mark their group keys for re-sharing by another member.
    await Backup.deleteOne({ userId: id });
    await Membership.updateMany({ userId: id }, { $set: { wrappedKey: null } });
  }

  user.keyBundle = body.bundle;
  user.markModified("keyBundle");
  await user.save();
  return json({ ok: true });
});
