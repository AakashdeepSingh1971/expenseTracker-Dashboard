// One sync pass: pull, decrypt, merge into this device, push if the server copy is behind.
// I/O is injected (see SyncDeps) so the rules here are unit-tested without a browser or server.

import { migrateLedger, type LedgerData } from "./books.ts";
import type { Sealed } from "./crypto.ts";
import { sameLedger } from "./sync.ts";

/** Above this the Settings page warns that the ledger is close to the sync limit. */
export const SEALED_WARN_CHARS = 3_500_000;
/** The server's cap on ciphertext length (backupSchema). */
export const SEALED_MAX_CHARS = 4_000_000;
/** Extra attempts after a 409 (another device wrote first). */
export const MAX_CONFLICT_RETRIES = 3;

export interface SyncDeps {
  pull(): Promise<{ sealed: Sealed; rev: number } | null>;
  /** Rejects with { status, message } on failure (status 0 = no connection). */
  push(sealed: Sealed, baseRev: number): Promise<{ rev: number }>;
  decrypt(sealed: Sealed): Promise<unknown>;
  encrypt(data: LedgerData): Promise<Sealed>;
  /** Resolves once this device's ledger has loaded. */
  getLocal(): Promise<LedgerData>;
  mergeRemote(remote: LedgerData): Promise<boolean>;
  /** False when the account's keys were reset on another device and this one still holds the old key. */
  keyIsCurrent(): Promise<boolean>;
}

export type SyncResult =
  | { state: "synced"; rev: number; nearLimit: boolean }
  | { state: "offline" }
  /** canReplace: the server copy is unreadable but this device has the current key, so it may overwrite it. */
  | { state: "paused"; reason: string; canReplace?: true };

export const OLD_KEY_REASON = "This device has an old encryption key. Lock it and unlock it again to use your new key";
export const UNREADABLE_REASON = "Your synced ledger was saved with an old key, so this device can't read it";

class CannotDecrypt extends Error {}
class OldKey extends Error {}

const statusOf = (err: unknown) => (err as { status?: unknown })?.status;
const messageOf = (err: unknown) => {
  const m = (err as { message?: unknown })?.message;
  return typeof m === "string" && m ? m : "Something went wrong";
};

/** Never rejects: every failure becomes "offline" or "paused" with a reason the person can read. */
export async function runSync(deps: SyncDeps): Promise<SyncResult> {
  try {
    for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt++) {
      const pulled = await deps.pull();
      let remote: LedgerData | null = null;
      if (!pulled) {
        // No server copy (first upload, or deleted by an encryption reset). Only a device with the
        // account's current key may create it, or the device that did the reset could never read it.
        if (!(await deps.keyIsCurrent())) throw new OldKey();
      } else {
        let raw: unknown;
        try {
          raw = await deps.decrypt(pulled.sealed);
        } catch {
          throw (await deps.keyIsCurrent()) ? new CannotDecrypt() : new OldKey();
        }
        remote = migrateLedger(raw);
        await deps.mergeRemote(remote);
      }

      // Read after the merge, so anything typed while the pull was in flight goes up too.
      const local = await deps.getLocal();
      if (pulled && remote && sameLedger(local, remote)) return { state: "synced", rev: pulled.rev, nearLimit: false };

      const sealed = await deps.encrypt(local);
      if (sealed.ct.length > SEALED_MAX_CHARS) return { state: "paused", reason: "Your ledger is too big to sync. Export still works" };
      try {
        const { rev } = await deps.push(sealed, pulled?.rev ?? 0);
        return { state: "synced", rev, nearLimit: sealed.ct.length > SEALED_WARN_CHARS };
      } catch (err) {
        if (statusOf(err) !== 409) throw err;
        // Another device wrote first: pull again and merge its changes.
      }
    }
    return { state: "paused", reason: "another device keeps changing your ledger" };
  } catch (err) {
    if (err instanceof OldKey) return { state: "paused", reason: OLD_KEY_REASON };
    if (err instanceof CannotDecrypt) return { state: "paused", reason: UNREADABLE_REASON, canReplace: true };
    if (statusOf(err) === 0) return { state: "offline" };
    if (typeof statusOf(err) === "number") return { state: "paused", reason: messageOf(err) };
    return { state: "paused", reason: "Something went wrong" };
  }
}
