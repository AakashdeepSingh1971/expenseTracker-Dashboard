"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { useVault } from "./vault";
import {
  decryptJSON,
  encryptJSON,
  newGroupKey,
  unwrapGroupKey,
  wrapGroupKey,
  type Sealed,
  type WrappedGroupKey,
} from "@/lib/crypto";
import type { GroupItem } from "@/lib/split";

// ---------- plaintext shapes (only ever exist on a member's device) ----------

export interface ExpenseEntry {
  kind: "expense";
  date: string;
  note: string;
  amount: number; // paise
  paidBy: string;
  shares: Record<string, number>;
  splitMode: "equal" | "exact";
}

export interface SettlementEntry {
  kind: "settlement";
  date: string;
  from: string;
  to: string;
  amount: number;
  method: "paid" | "outside" | "written-off";
}

export type EntryData = ExpenseEntry | SettlementEntry;

export interface DecryptedEntry {
  id: string;
  authorId: string;
  createdAt: string;
  data: EntryData;
}

export interface Member {
  userId: string;
  name: string;
  email?: string;
  role: "owner" | "member";
  removedAt: string | null;
  needsKey: boolean;
  publicKey?: JsonWebKey;
}

export interface GroupSummary {
  id: string;
  name: string;
  role: "owner" | "member";
  locked: boolean; // we hold no usable key for it (needs re-share)
}

// Unwrapped group keys, cached per session in memory only.
const keyCache = new Map<string, CryptoKey>();

async function groupKey(groupId: string, wrapped: WrappedGroupKey | null, privateKey: CryptoKey) {
  const cached = keyCache.get(groupId);
  if (cached) return cached;
  if (!wrapped) return null;
  try {
    const k = await unwrapGroupKey(wrapped, privateKey);
    keyCache.set(groupId, k);
    return k;
  } catch {
    return null; // wrapped for an older key pair (account was reset)
  }
}

export function toGroupItem(d: EntryData): GroupItem {
  return d.kind === "expense"
    ? { kind: "expense", paidBy: d.paidBy, amount: d.amount, shares: d.shares }
    : { kind: "settlement", from: d.from, to: d.to, amount: d.amount };
}

// ---------- queries ----------

export function useGroups() {
  const { keys } = useVault();
  return useQuery({
    queryKey: ["groups"],
    enabled: !!keys,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<GroupSummary[]> => {
      const { groups } = await api<{
        groups: { id: string; name: Sealed; role: "owner" | "member"; wrappedKey: WrappedGroupKey | null }[];
      }>("/api/groups");
      return Promise.all(
        groups.map(async (g) => {
          const k = await groupKey(g.id, g.wrappedKey, keys!.privateKey);
          const name = k ? await decryptJSON<string>(k, g.name).catch(() => "Unreadable group") : "Locked group";
          return { id: g.id, name, role: g.role, locked: !k };
        }),
      );
    },
  });
}

export function useGroup(id: string) {
  const { keys } = useVault();
  return useQuery({
    queryKey: ["groups", id],
    enabled: !!keys,
    refetchInterval: 20_000, // no realtime: poll while the group is open
    queryFn: async () => {
      const detail = await api<{
        group: { id: string; name: Sealed; ownerId: string };
        myRole: "owner" | "member";
        myWrappedKey: WrappedGroupKey | null;
        members: Member[];
      }>(`/api/groups/${id}`);
      const k = await groupKey(id, detail.myWrappedKey, keys!.privateKey);
      if (!k) return { ...detail, name: "Locked group", locked: true as const, entries: [] as DecryptedEntry[] };

      const { entries } = await api<{
        entries: { id: string; authorId: string; data: Sealed; createdAt: string }[];
      }>(`/api/groups/${id}/entries`);
      const decrypted: DecryptedEntry[] = [];
      for (const e of entries) {
        try {
          decrypted.push({ id: e.id, authorId: e.authorId, createdAt: e.createdAt, data: await decryptJSON(k, e.data) });
        } catch {
          // Skip anything that fails authentication rather than show tampered data.
        }
      }
      return {
        ...detail,
        name: await decryptJSON<string>(k, detail.group.name),
        locked: false as const,
        entries: decrypted,
      };
    },
  });
}

// ---------- mutations ----------

export function useCreateGroup() {
  const { keys } = useVault();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const k = await newGroupKey();
      const body = { name: await encryptJSON(k, name), wrappedKey: await wrapGroupKey(k, keys!.publicKey) };
      const { id } = await api<{ id: string }>("/api/groups", { method: "POST", json: body });
      keyCache.set(id, k);
      return id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["groups"] }),
  });
}

function useGroupMutation<V>(groupId: string, fn: (vars: V, key: CryptoKey) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: V) => {
      const k = keyCache.get(groupId);
      if (!k) throw new Error("Unlock this group first");
      return fn(vars, k);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["groups", groupId] }),
  });
}

export function useAddEntry(groupId: string) {
  return useGroupMutation<EntryData>(groupId, async (data, k) =>
    api(`/api/groups/${groupId}/entries`, { method: "POST", json: { data: await encryptJSON(k, data) } }),
  );
}

export function useUpdateEntry(groupId: string) {
  return useGroupMutation<{ id: string; data: EntryData }>(groupId, async ({ id, data }, k) =>
    api(`/api/groups/${groupId}/entries/${id}`, { method: "PUT", json: { data: await encryptJSON(k, data) } }),
  );
}

export function useDeleteEntry(groupId: string) {
  return useGroupMutation<string>(groupId, (id) => api(`/api/groups/${groupId}/entries/${id}`, { method: "DELETE" }));
}

export function useInviteMember(groupId: string) {
  return useGroupMutation<string>(groupId, async (email, k) => {
    const { user } = await api<{ user: { id: string; publicKey: JsonWebKey } }>(
      `/api/users/lookup?email=${encodeURIComponent(email)}`,
    );
    return api(`/api/groups/${groupId}/members`, {
      method: "POST",
      json: { userId: user.id, wrappedKey: await wrapGroupKey(k, user.publicKey) },
    });
  });
}

/** Give the group key again to a member who reset their encryption. */
export function useReshareKey(groupId: string) {
  return useGroupMutation<Member>(groupId, async (m, k) => {
    if (!m.publicKey) throw new Error("They need to set up encryption again first");
    return api(`/api/groups/${groupId}/members/${m.userId}`, {
      method: "PUT",
      json: { wrappedKey: await wrapGroupKey(k, m.publicKey) },
    });
  });
}

export function useRemoveMember(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api(`/api/groups/${groupId}/members/${userId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["groups"] }),
  });
}

export function useDeleteGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => api(`/api/groups/${groupId}`, { method: "DELETE" }),
    onSuccess: (_d, groupId) => {
      keyCache.delete(groupId);
      qc.invalidateQueries({ queryKey: ["groups"] });
    },
  });
}
