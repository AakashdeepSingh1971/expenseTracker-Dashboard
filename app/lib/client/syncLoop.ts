"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import { idbGet, idbSet } from "./idb";
import { loadedLedgerData, mergeRemote, onLocalChange } from "./ledger";
import { useVault } from "./vault";
import { decryptJSON, encryptJSON, type KeyBundle, type Sealed } from "@/lib/crypto";
import { migrateLedger } from "@/lib/books";
import { entryCount } from "@/lib/sync";
import { OLD_KEY_REASON, runSync, type SyncDeps } from "@/lib/syncRun";
import { singleFlight } from "@/lib/singleFlight";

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
  /** Paused because the server copy was saved with an old key; this device may replace it. */
  canReplace?: boolean;
  nearLimit: boolean;
}

const OFF: SyncRecord = { enabled: false, userId: null, lastSyncedRev: 0, lastSyncedAt: null };

let record: SyncRecord = OFF;
let status: SyncStatus = { enabled: false, state: "off", lastSyncedAt: null, nearLimit: false };
let loading: Promise<void> | null = null;
/** True when this device changed since its last successful sync (then a full sync is needed). */
let dirty = true;
/** Set by useLedgerSync while signed in and unlocked. */
let session: { userId: string; masterKey: CryptoKey; publicKey: JsonWebKey } | null = null;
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

/** Same key pair as the account's current one? (A reset makes a new pair; a passphrase change keeps it.) */
async function keyIsCurrent(publicKey: JsonWebKey): Promise<boolean> {
  const { bundle } = await api<{ bundle: KeyBundle | null }>("/api/keys");
  return !!bundle && bundle.publicKey.x === publicKey.x && bundle.publicKey.y === publicKey.y;
}

function deps({ masterKey, publicKey }: { masterKey: CryptoKey; publicKey: JsonWebKey }): SyncDeps {
  return {
    pull: async () => {
      const { backup } = await api<{ backup: { data: Sealed; rev: number } | null }>("/api/backup");
      return backup ? { sealed: backup.data, rev: backup.rev } : null;
    },
    push: async (sealed, baseRev) => api<{ rev: number }>("/api/backup", { method: "PUT", json: { data: sealed, baseRev } }),
    decrypt: (sealed) => decryptJSON<unknown>(masterKey, sealed),
    encrypt: (data) => encryptJSON(masterKey, data),
    getLocal: loadedLedgerData,
    mergeRemote,
    keyIsCurrent: () => keyIsCurrent(publicKey),
  };
}

/**
 * Runs one sync now if sync is on for this account and the device is unlocked. Never runs two at
 * once; a call during a run triggers one more run afterwards, so a change made meanwhile is uploaded.
 */
export const syncNow = singleFlight(async () => {
  await loadRecord();
  const s = session;
  if (!s || !activeFor(s.userId)) return;
  // Nothing changed here since the last sync: ask only for the server's version, and skip the
  // download when no other device has written either.
  if (!dirty && record.lastSyncedAt !== null && status.state === "synced") {
    try {
      const { rev } = await api<{ rev: number | null }>("/api/backup?rev");
      if (rev === record.lastSyncedRev) {
        await saveRecord({ ...record, lastSyncedAt: Date.now() });
        return;
      }
    } catch {
      // fall through to a full sync, which reports offline or paused properly
    }
  }
  dirty = false; // a change made from here on sets it again and triggers one more run
  setStatus({ state: "syncing", reason: undefined, canReplace: undefined });
  const result = await runSync(deps(s));
  if (result.state !== "synced") dirty = true;
  if (result.state === "synced") {
    // No upload happened when the rev is unchanged, so the size is unchanged too: keep the old warning.
    const nearLimit = result.rev === record.lastSyncedRev ? status.nearLimit || result.nearLimit : result.nearLimit;
    await saveRecord({ ...record, lastSyncedRev: result.rev, lastSyncedAt: Date.now() });
    setStatus({ state: "synced", nearLimit });
  } else if (result.state === "offline") {
    setStatus({ state: "offline" });
  } else {
    setStatus({ state: "paused", reason: result.reason, canReplace: result.canReplace });
  }
});

/**
 * Turns sync on or off for this device (and the signed-in account). Turning on syncs straight away.
 * `who` lets the Settings page pass the unlocked keys directly, so turning on right after unlocking works.
 */
export async function setSyncEnabled(on: boolean, who?: { userId: string; masterKey: CryptoKey; publicKey: JsonWebKey }): Promise<void> {
  await loadRecord();
  if (on && who) session = who;
  if (on && !session) throw new Error("Unlock to turn on sync");
  await saveRecord(on ? { ...record, enabled: true, userId: session!.userId } : { ...record, enabled: false });
  if (on) await syncNow();
  else setStatus({ state: "off", reason: undefined });
}

/**
 * The server copy can't be read with the current key (an old-key device saved it after a reset):
 * delete it and upload this device's ledger in its place.
 */
export async function replaceSyncedCopy(): Promise<void> {
  if (!session || !(await keyIsCurrent(session.publicKey))) throw new Error(OLD_KEY_REASON);
  await api("/api/backup", { method: "DELETE" });
  await syncNow();
}

/** For the first turn-on: how many entries are here and how many are in the synced copy. */
export async function previewFirstSync(masterKey: CryptoKey): Promise<{ local: number; remote: number }> {
  const local = entryCount(await loadedLedgerData());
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
      // Key problems need the person to act, so don't promise a retry.
      return s.canReplace || s.reason === OLD_KEY_REASON ? `Sync paused: ${s.reason}` : `Sync paused: ${s.reason ?? "unknown error"}, retrying`;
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
  const publicKey = keys?.publicKey ?? null;

  useEffect(() => {
    let cancelled = false;
    void loadRecord().then(() => {
      if (cancelled) return;
      if (authStatus !== "signed-in" || !userId) {
        session = null;
        setStatus({ state: "off" });
      } else if (!activeFor(userId)) {
        session = masterKey && publicKey ? { userId, masterKey, publicKey } : null;
        setStatus({ state: "off" });
      } else if (!masterKey) {
        session = null;
        setStatus({ state: "locked" });
      } else {
        session = publicKey ? { userId, masterKey, publicKey } : null;
        void syncNow();
      }
    });

    if (authStatus !== "signed-in" || !userId || !masterKey) return () => void (cancelled = true);

    let debounce: ReturnType<typeof setTimeout> | undefined;
    const run = () => void syncNow();
    const later = () => {
      dirty = true;
      clearTimeout(debounce);
      debounce = setTimeout(run, DEBOUNCE_MS);
    };
    const onVisible = () => document.visibilityState === "visible" && run();
    const stopLocal = onLocalChange(later);
    // Hidden tabs don't poll; they sync when they become visible again.
    const timer = setInterval(() => document.visibilityState === "visible" && run(), EVERY_MS);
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
  }, [authStatus, userId, masterKey, publicKey]);
}

