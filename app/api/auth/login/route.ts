import bcrypt from "bcryptjs";
import { route, readBody, json, fail, rateLimit, clientIp } from "@/lib/server/http";
import { loginSchema } from "@/lib/server/schemas";
import { User } from "@/lib/server/models";
import { startSession } from "@/lib/server/session";

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

export const POST = route(async (req) => {
  const { email, password } = await readBody(req, loginSchema);
  // Per account (slows guessing one password) and per IP (slows spraying many accounts).
  await rateLimit(`login:email:${email}`, 10, 15 * 60);
  await rateLimit(`login:ip:${clientIp(req)}`, 50, 15 * 60);
  const user = await User.findOne({ email });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw fail(401, "Email or password is incorrect");
  await startSession(String(user._id));
  return json({ user: { id: String(user._id), name: user.name, email: user.email, hasKeys: !!user.keyBundle } });
});
