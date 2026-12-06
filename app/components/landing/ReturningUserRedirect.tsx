"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { idbGet } from "@/lib/client/idb";

/**
 * The home page is for first-time visitors. Anyone who already has expenses on this device
 * goes straight to Expenses. The in-app logo links to "/?home", which skips this so the
 * home page stays reachable.
 */
export function ReturningUserRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("home")) return;
    let cancelled = false;
    // Storage can hang in some private modes; if it doesn't answer quickly, stay on the home page.
    const timeout = new Promise<undefined>((r) => setTimeout(() => r(undefined), 2500));
    Promise.race([idbGet<{ expenses?: unknown[]; credits?: unknown[] }>("ledger"), timeout])
      .then((ledger) => {
        if (!cancelled && (ledger?.expenses?.length ?? 0) + (ledger?.credits?.length ?? 0) > 0) router.replace("/expenses");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
