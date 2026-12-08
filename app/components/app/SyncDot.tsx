"use client";

import { syncStatusText, useSyncStatus } from "@/lib/client/syncLoop";
import { cn } from "@/lib/utils";

/** Small sync light: green synced, grey off, amber syncing / offline / locked / paused. Hidden while sync is off. */
export function SyncDot({ className }: { className?: string }) {
  const status = useSyncStatus();
  if (!status.enabled) return null;
  const label = syncStatusText(status);
  const color = status.state === "synced" ? "bg-emerald-500" : status.state === "off" ? "bg-muted-foreground/40" : "bg-amber-500";
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex size-6 items-center justify-center", className)}>
      <span className={cn("size-2 rounded-full", color, status.state === "syncing" && "motion-safe:animate-pulse")} />
    </span>
  );
}
