"use client";

import { api } from "./api";
import { replaceLedger, type LedgerData } from "./ledger";
import { decryptJSON, type Sealed } from "@/lib/crypto";

// Uploading is done by sync (syncLoop.ts); this file keeps the manual "make this device match" restore.

export async function lastBackupTime(): Promise<Date | null> {
  const { backup } = await api<{ backup: { updatedAt: string } | null }>("/api/backup");
  return backup ? new Date(backup.updatedAt) : null;
}

/** Downloads, decrypts and replaces this device's ledger. Returns the number of entries (expenses and income) restored. */
export async function restoreBackup(masterKey: CryptoKey): Promise<number> {
  const { backup } = await api<{ backup: { data: Sealed } | null }>("/api/backup");
  if (!backup) throw new Error("There's no backup on this account yet");
  const data = await decryptJSON<LedgerData>(masterKey, backup.data);
  await replaceLedger(data);
  // Older backups (version 1 and 2) have no credits.
  return (data.expenses?.length ?? 0) + (data.credits?.length ?? 0);
}
