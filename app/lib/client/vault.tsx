"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { idbDel, idbGet, idbSet } from "./idb";
import {
  changePassphrase as rewrapPassphrase,
  createKeyBundle,
  recoverWithKey,
  unlockWithPassphrase,
  type KeyBundle,
  type UnlockedKeys,
} from "@/lib/crypto";

export interface Me {
  id: string;
  name: string;
  email: string;
  hasKeys: boolean;
}

type Status = "loading" | "signed-out" | "signed-in";

interface Vault {
  status: Status;
  me: Me | null;
  keys: UnlockedKeys | null;
  signUp(name: string, email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Deletes the account and its server data. Expenses on this device are kept. */
  deleteAccount(): Promise<void>;
  /** First-time setup. Returns the recovery key, which must be shown once. */
  setUpEncryption(passphrase: string): Promise<string>;
  unlock(passphrase: string): Promise<void>;
  recover(recoveryKey: string, newPassphrase: string): Promise<void>;
  changePassphrase(current: string, next: string): Promise<void>;
  /** Lost both passphrase and recovery key: new keys, old backup and group access are gone. */
  resetEncryption(passphrase: string): Promise<string>;
  lock(): Promise<void>;
}

const VaultContext = createContext<Vault | null>(null);

// Unlocked keys are kept in IndexedDB as non-extractable CryptoKeys, so this device stays
// unlocked across visits but the raw key bytes can never be read back out by script.
const KEYS_SLOT = (userId: string) => `keys:${userId}`;

export function VaultProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [keys, setKeys] = useState<UnlockedKeys | null>(null);

  const adoptUser = useCallback(async (user: Me) => {
    setMe(user);
    setStatus("signed-in");
    const saved = await idbGet<UnlockedKeys>(KEYS_SLOT(user.id)).catch(() => undefined);
    setKeys(user.hasKeys && saved ? saved : null);
  }, []);

  useEffect(() => {
    api<{ user: Me }>("/api/auth/me")
      .then(({ user }) => adoptUser(user))
      .catch(() => setStatus("signed-out"));
  }, [adoptUser]);

  const storeKeys = useCallback(
    async (k: UnlockedKeys) => {
      setKeys(k);
      if (me) await idbSet(KEYS_SLOT(me.id), k);
    },
    [me],
  );

  const fetchBundle = async () => {
    const { bundle } = await api<{ bundle: KeyBundle | null }>("/api/keys");
    if (!bundle) throw new Error("Encryption isn't set up on this account yet");
    return bundle;
  };

  const vault = useMemo<Vault>(
    () => ({
      status,
      me,
      keys,
      async signUp(name, email, password) {
        const { user } = await api<{ user: Me }>("/api/auth/signup", { method: "POST", json: { name, email, password } });
        await adoptUser(user);
      },
      async signIn(email, password) {
        const { user } = await api<{ user: Me }>("/api/auth/login", { method: "POST", json: { email, password } });
        await adoptUser(user);
      },
      async signOut() {
        if (me) await idbDel(KEYS_SLOT(me.id)).catch(() => undefined);
        await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        qc.clear();
        setKeys(null);
        setMe(null);
        setStatus("signed-out");
      },
      async deleteAccount() {
        await api("/api/auth/me", { method: "DELETE" });
        if (me) await idbDel(KEYS_SLOT(me.id)).catch(() => undefined);
        qc.clear();
        setKeys(null);
        setMe(null);
        setStatus("signed-out");
      },
      async setUpEncryption(passphrase) {
        const { bundle, recoveryKey, keys: k } = await createKeyBundle(passphrase);
        await api("/api/keys", { method: "PUT", json: { mode: "create", bundle } });
        setMe((m) => (m ? { ...m, hasKeys: true } : m));
        await storeKeys(k);
        return recoveryKey;
      },
      async unlock(passphrase) {
        const bundle = await fetchBundle();
        try {
          await storeKeys(await unlockWithPassphrase(bundle, passphrase));
        } catch {
          throw new Error("That passphrase doesn't match. Try again or use your recovery key.");
        }
        qc.invalidateQueries({ queryKey: ["groups"] });
      },
      async recover(recoveryKey, newPassphrase) {
        const bundle = await fetchBundle();
        let result;
        try {
          result = await recoverWithKey(bundle, recoveryKey, newPassphrase);
        } catch {
          throw new Error("That recovery key doesn't match this account. Check each group of 4 characters.");
        }
        await api("/api/keys", { method: "PUT", json: { mode: "update-passphrase", bundle: result.bundle } });
        await storeKeys(result.keys);
        qc.invalidateQueries({ queryKey: ["groups"] });
      },
      async changePassphrase(current, next) {
        const bundle = await fetchBundle();
        let updated;
        try {
          updated = await rewrapPassphrase(bundle, current, next);
        } catch {
          throw new Error("Your current passphrase is incorrect");
        }
        await api("/api/keys", { method: "PUT", json: { mode: "update-passphrase", bundle: updated } });
      },
      async resetEncryption(passphrase) {
        const { bundle, recoveryKey, keys: k } = await createKeyBundle(passphrase);
        await api("/api/keys", { method: "PUT", json: { mode: "reset", bundle } });
        await storeKeys(k);
        qc.invalidateQueries();
        return recoveryKey;
      },
      async lock() {
        if (me) await idbDel(KEYS_SLOT(me.id)).catch(() => undefined);
        setKeys(null);
        qc.removeQueries({ queryKey: ["groups"] });
      },
    }),
    [status, me, keys, adoptUser, storeKeys, qc],
  );

  return <VaultContext.Provider value={vault}>{children}</VaultContext.Provider>;
}

export function useVault(): Vault {
  const v = useContext(VaultContext);
  if (!v) throw new Error("useVault must be used inside VaultProvider");
  return v;
}
