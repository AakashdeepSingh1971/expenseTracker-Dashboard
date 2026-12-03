import { z } from "zod";
import { route, requireUser, json, fail, rateLimit } from "@/lib/server/http";
import { User } from "@/lib/server/models";

// Used when inviting someone to a group: returns their public key so the inviter
// can wrap the group key for them on the device.
export const GET = route(async (req) => {
  const me = await requireUser();
  await rateLimit(`lookup:${me}`, 30, 60 * 60); // limits email enumeration
  const email = z.string().trim().toLowerCase().email().safeParse(new URL(req.url).searchParams.get("email"));
  if (!email.success) throw fail(400, "Enter a valid email");
  const user = await User.findOne({ email: email.data }).select("name keyBundle").lean();
  if (!user) throw fail(404, "No account uses this email. Ask them to sign up first.");
  const bundle = user.keyBundle as { publicKey?: JsonWebKey } | null;
  if (!bundle?.publicKey) throw fail(409, "They need to turn on encryption in Settings before joining a group.");
  return json({ user: { id: String(user._id), name: user.name, publicKey: bundle.publicKey } });
});
