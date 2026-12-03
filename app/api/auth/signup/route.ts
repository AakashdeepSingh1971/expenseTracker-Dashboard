import bcrypt from "bcryptjs";
import { route, readBody, json, fail, rateLimit, clientIp } from "@/lib/server/http";
import { signupSchema } from "@/lib/server/schemas";
import { User } from "@/lib/server/models";
import { startSession } from "@/lib/server/session";

export const POST = route(async (req) => {
  const { name, email, password } = await readBody(req, signupSchema);
  await rateLimit(`signup:ip:${clientIp(req)}`, 10, 60 * 60);
  if (await User.exists({ email })) throw fail(409, "An account with this email already exists. Sign in instead.");
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  await startSession(String(user._id));
  return json({ user: { id: String(user._id), name: user.name, email: user.email, hasKeys: false } });
});
