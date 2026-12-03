"use client";

import { useSyncExternalStore } from "react";
import { idbGet, idbSet, requestPersistentStorage } from "./idb";
import type { Category } from "@/lib/categories";

// Personal ledger: lives only on this device (IndexedDB). Optional encrypted backup
// copies it to the server as one ciphertext blob (see backup.ts).

export interface PersonalExpense {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // paise
  category: Category;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface LedgerData {
  version: 1;
  expenses: PersonalExpense[];
  monthlyBudget: number | null; // paise
  updatedAt: number;
}

interface LedgerState extends LedgerData {
  loaded: boolean;
  /** True when this browser blocks on-device storage (e.g. some private modes). Data then lives in memory only. */
  storageError: boolean;
}

const KEY = "ledger";
const empty: LedgerState = { version: 1, expenses: [], monthlyBudget: null, updatedAt: 0, loaded: false, storageError: false };

let state: LedgerState = empty;
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function emit() {
  for (const l of listeners) l();
}

function load() {
  if (!loading) {
    // Some browsers never answer when storage is blocked, so give up after a few seconds.
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("storage timeout")), 4000));
    loading = Promise.race([idbGet<LedgerData>(KEY), timeout])
      .then((saved) => {
        state = { ...empty, ...(saved ?? {}), loaded: true };
      })
      .catch(() => {
        state = { ...empty, loaded: true, storageError: true };
      })
      .finally(emit);
  }
  return loading;
}

type Draft = Omit<LedgerState, "loaded" | "updatedAt" | "storageError">;

/** Applies a change after the saved ledger has loaded, so nothing on disk is overwritten. */
async function commit(change: (current: LedgerState) => Draft) {
  await load();
  state = { ...change(state), updatedAt: Date.now(), loaded: true, storageError: state.storageError };
  emit();
  if (state.storageError) return; // kept in memory for this visit only
  const { loaded: _loaded, storageError: _se, ...data } = state;
  await idbSet(KEY, data);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  void load();
  return () => listeners.delete(fn);
}

export function useLedger(): LedgerState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => empty,
  );
}

export function getLedgerData(): LedgerData {
  const { loaded: _loaded, storageError: _se, ...data } = state;
  return data;
}

const newId = () => globalThis.crypto.randomUUID();

export type ExpenseInput = Pick<PersonalExpense, "date" | "amount" | "category" | "note">;

export async function addExpense(input: ExpenseInput) {
  const now = Date.now();
  await commit((s) => ({ ...s, expenses: [{ ...input, id: newId(), createdAt: now, updatedAt: now }, ...s.expenses] }));
  if (state.expenses.length === 1) void requestPersistentStorage();
}

export async function updateExpense(id: string, patch: Partial<ExpenseInput>) {
  await commit((s) => ({
    ...s,
    expenses: s.expenses.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)),
  }));
}

export async function removeExpense(id: string) {
  await commit((s) => ({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }));
}

export async function restoreExpense(expense: PersonalExpense) {
  await commit((s) => ({ ...s, expenses: [expense, ...s.expenses.filter((e) => e.id !== expense.id)] }));
}

export async function setMonthlyBudget(paise: number | null) {
  await commit((s) => ({ ...s, monthlyBudget: paise }));
}

/** Replaces everything on this device, e.g. when restoring a backup. */
export async function replaceLedger(data: LedgerData) {
  await commit(() => ({ version: 1, expenses: data.expenses ?? [], monthlyBudget: data.monthlyBudget ?? null }));
}

// ---------- derived numbers (all computed on the device) ----------

export function expensesInMonth(expenses: PersonalExpense[], month: string) {
  return expenses.filter((e) => e.date.startsWith(month));
}

export function sum(expenses: PersonalExpense[]) {
  return expenses.reduce((a, e) => a + e.amount, 0);
}

export function byCategory(expenses: PersonalExpense[]) {
  const totals = new Map<Category, number>();
  for (const e of expenses) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  return [...totals.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
}

export function sortByDateDesc(expenses: PersonalExpense[]) {
  return [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}
