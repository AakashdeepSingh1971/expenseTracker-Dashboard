"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import { idbGet, idbSet } from "./idb";
import { getLedgerData, mergeRemote, onLocalChange } from "./ledger";
import { useVault } from "./vault";
import { decryptJSON, encryptJSON, type Sealed } from "@/lib/crypto";
import { migrateLedger } from "@/lib/books";
import { entryCount } from "@/lib/sync";
import { runSync, type SyncDeps } from "@/lib/syncRun";

// Keeps this device's ledger in step with the encrypted copy on the server, while Sync is on.
// The rules live in syncRun.ts and sync.ts; this file only decides when to run and holds the status.

const SLOT = "sync";
const DEBOUNCE_MS = 3_000;
const EVERY_MS = 5 * 60_000;

/** Per device. `userId` is the account that turned sync on, so another account never receives this ledger. */
interface SyncRecord {
  enabled: boolean;
  userId: string | null;
  lastSyncedRev: number;
  lastSyncedAt: number | null;
}

export type SyncState = "off" | "syncing" | "synced" | "offline" | "locked" | "paused";
export interface SyncStatus {
  enabled: boolean;
  state: SyncState;
  lastSyncedAt: number | null;
  reason?: string;
  nearLimit: boolean;
}

const OFF: SyncRecord = { enabled: false, userId: null, lastSyncedRev: 0, lastSyncedAt: null };

let record: SyncRecord = OFF;
let status: SyncStatus = { enabled: false, state: "off", lastSyncedAt: null, nearLimit: false };
let loading: Promise<void> | null = null;
let inFlight: Promise<void> | null = null;
/** Set by useLedgerSync while signed in and unlocked. */
let session: { userId: string; masterKey: CryptoKey } | null = null;
const listeners = new Set<() => void>();

function setStatus(next: Partial<SyncStatus>) {
  status = { ...status, ...next };
  for (const l of listeners) l();
}

function loadRecord() {
  loading ??= idbGet<SyncRecord>(SLOT)
    .then((saved) => {
      record = saved ? { ...OFF, ...saved } : OFF;
    })
    .catch(() => {
      record = OFF;
    })
    .then(() => setStatus({ enabled: record.enabled, lastSyncedAt: record.lastSyncedAt }));
  return loading;
}

async function saveRecord(next: SyncRecord) {
  record = next;
  await idbSet(SLOT, next).catch(() => {});
  setStatus({ enabled: next.enabled, lastSyncedAt: next.lastSyncedAt });
}

const activeFor = (userId: string) => record.enabled && record.userId === userId;

function deps(masterKey: CryptoKey): SyncDeps {
  return {
    pull: async () => {
      const { backup } = await api<{ backup: { data: Sealed; rev: number } | null }>("/api/backup");
      return backup ? { sealed: backup.data, rev: backup.rev } : null;
    },
    push: async (sealed, baseRev) => api<{ rev: number }>("/api/backup", { method: "PUT", json: { data: sealed, baseRev } }),
    decrypt: (sealed) => decryptJSON<unknown>(masterKey, sealed),
    encrypt: (data) => encryptJSON(masterKey, data),
    getLocal: getLedgerData,
    mergeRemote,
  };
}

/** Runs one sync now if sync is on for this account and the device is unlocked. Never runs two at once. */
export function syncNow(): Promise<void> {
  inFlight ??= (async () => {
    try {
      await loadRecord();
      const s = session;
      if (!s || !activeFor(s.userId)) return;
      setStatus({ state: "syncing", reason: undefined });
      const result = await runSync(deps(s.masterKey));
      if (result.state === "synced") {
        // No upload happened when the rev is unchanged, so the size is unchanged too: keep the old warning.
        const nearLimit = result.rev === record.lastSyncedRev ? status.nearLimit || result.nearLimit : result.nearLimit;
        await saveRecord({ ...record, lastSyncedRev: result.rev, lastSyncedAt: Date.now() });
        setStatus({ state: "synced", nearLimit });
      } else if (result.state === "offline") {
        setStatus({ state: "offline" });
      } else {
        setStatus({ state: "paused", reason: result.reason });
      }
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Turns sync on or off for this device (and the signed-in account). Turning on syncs straight away. */
export async function setSyncEnabled(on: boolean): Promise<void> {
  await loadRecord();
  if (on && !session) throw new Error("Unlock to turn on sync");
  await saveRecord(on ? { ...record, enabled: true, userId: session!.userId } : { ...record, enabled: false });
  if (on) await syncNow();
  else setStatus({ state: "off", reason: undefined });
}

/** For the first turn-on: how many entries are here and how many are in the synced copy. */
export async function previewFirstSync(masterKey: CryptoKey): Promise<{ local: number; remote: number }> {
  const local = entryCount(getLedgerData());
  const { backup } = await api<{ backup: { data: Sealed } | null }>("/api/backup");
  if (!backup) return { local, remote: 0 };
  try {
    return { local, remote: entryCount(migrateLedger(await decryptJSON<unknown>(masterKey, backup.data))) };
  } catch {
    throw new Error("This device can't read your synced ledger. Its key may have been reset on another device");
  }
}

/** True once sync was turned on at least once on this device. */
export async function syncWasEverEnabled(): Promise<boolean> {
  await loadRecord();
  return record.userId !== null;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  void loadRecord();
  return () => listeners.delete(fn);
}

const SERVER_STATUS: SyncStatus = { enabled: false, state: "off", lastSyncedAt: null, nearLimit: false };

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => status, () => SERVER_STATUS);
}

/** The status line shown in Settings and as the header dot's label. */
export function syncStatusText(s: SyncStatus, now = Date.now()): string {
  switch (s.state) {
    case "syncing":
      return "Syncing…";
    case "offline":
      return "Offline, will sync when you're back online";
    case "locked":
      return "Locked, unlock to sync";
    case "paused":
      return `Sync paused: ${s.reason ?? "unknown error"}, retrying`;
    case "synced": {
      if (!s.lastSyncedAt || now - s.lastSyncedAt < 60_000) return "Synced just now";
      const min = Math.round((now - s.lastSyncedAt) / 60_000);
      return min < 60 ? `Synced ${min} min ago` : `Synced at ${new Date(s.lastSyncedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
    }
    default:
      return "Sync is off on this device";
  }
}

/** Mounted once (AppShell): runs sync on open, after changes, on focus, when back online and every 5 minutes. */
export function useLedgerSync(): void {
  const { status: authStatus, me, keys } = useVault();
  const userId = me?.id ?? null;
  const masterKey = keys?.masterKey ?? null;

  useEffect(() => {
    let cancelled = false;
    void loadRecord().then(() => {
      if (cancelled) return;
      if (authStatus !== "signed-in" || !userId) {
        session = null;
        setStatus({ state: "off" });
      } else if (!activeFor(userId)) {
        session = masterKey ? { userId, masterKey } : null;
        setStatus({ state: "off" });
      } else if (!masterKey) {
        session = null;
        setStatus({ state: "locked" });
      } else {
        session = { userId, masterKey };
        void syncNow();
      }
    });

    if (authStatus !== "signed-in" || !userId || !masterKey) return () => void (cancelled = true);

    let debounce: ReturnType<typeof setTimeout> | undefined;
    const run = () => void syncNow();
    const later = () => {
      clearTimeout(debounce);
      debounce = setTimeout(run, DEBOUNCE_MS);
    };
    const onVisible = () => document.visibilityState === "visible" && run();
    const stopLocal = onLocalChange(later);
    const timer = setInterval(run, EVERY_MS);
    window.addEventListener("focus", run);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      clearInterval(timer);
      stopLocal();
      window.removeEventListener("focus", run);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
      session = null;
    };
  }, [authStatus, userId, masterKey]);
}

