import { route, json } from "@/lib/server/http";
import { endSession } from "@/lib/server/session";

export const POST = route(async () => {
  await endSession();
  return json({ ok: true });
});
