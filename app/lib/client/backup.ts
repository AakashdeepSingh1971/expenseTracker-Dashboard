"use client";

import { api } from "./api";
import { getLedgerData, replaceLedger, type LedgerData } from "./ledger";
import { decryptJSON, encryptJSON, type Sealed } from "@/lib/crypto";

/** Encrypts the whole personal ledger on this device and uploads only the ciphertext. */
export async function backUpNow(masterKey: CryptoKey): Promise<Date> {
  const data = await encryptJSON(masterKey, getLedgerData());
  const { updatedAt } = await api<{ updatedAt: string }>("/api/backup", { method: "PUT", json: { data } });
  return new Date(updatedAt);
}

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
