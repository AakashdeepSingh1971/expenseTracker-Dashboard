"use client";

import { useSyncExternalStore } from "react";
import { idbGet, idbSet, requestPersistentStorage } from "./idb";
import type { Category } from "@/lib/categories";
import { MAX_BOOKS, cleanBookName, defaultBook, migrateLedger, nextBookColor, type Book, type LedgerData, type PersonalExpense } from "@/lib/books";

export type { Book, LedgerData, PersonalExpense } from "@/lib/books";

// Personal ledger store: lives only on this device (IndexedDB). It holds every ledger ("book")
// and its expenses. Optional encrypted backup copies it to the server as one ciphertext blob (see backup.ts).

interface LedgerState extends LedgerData {
  loaded: boolean;
  /** True when this browser blocks on-device storage (e.g. some private modes). Data then lives in memory only. */
  storageError: boolean;
}

const KEY = "ledger";
const empty: LedgerState = { version: 2, books: [defaultBook()], expenses: [], monthlyBudget: null, updatedAt: 0, loaded: false, storageError: false };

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
    loading = Promise.race([idbGet<unknown>(KEY), timeout])
      .then((saved) => {
        // Older saves (version 1, no ledgers) are upgraded here; the upgrade is written on the next change.
        state = { ...migrateLedger(saved), loaded: true, storageError: false };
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

export type ExpenseInput = Pick<PersonalExpense, "bookId" | "date" | "amount" | "category" | "note">;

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

/** Replaces everything on this device, e.g. when restoring a backup (old backups are upgraded). */
export async function replaceLedger(data: unknown) {
  const { updatedAt: _u, ...next } = migrateLedger(data);
  await commit(() => next);
}

/** Deletes every expense but keeps the ledgers and the budget. */
export async function clearExpenses() {
  await commit((s) => ({ ...s, expenses: [] }));
}

// ---------- ledgers ----------

const cleanName = cleanBookName;

/** Creates a ledger and returns its id. */
export async function addBook(name: string): Promise<string> {
  const clean = cleanName(name);
  await load();
  if (state.books.length >= MAX_BOOKS) throw new Error(`You can have up to ${MAX_BOOKS} ledgers`);
  if (state.books.some((b) => b.name.toLowerCase() === clean.toLowerCase())) throw new Error(`There's already a ledger called ${clean}`);
  const id = newId();
  await commit((s) => ({ ...s, books: [...s.books, { id, name: clean, color: nextBookColor(s.books) }] }));
  return id;
}

export async function updateBook(id: string, patch: Partial<Pick<Book, "name" | "color">>) {
  const name = patch.name === undefined ? undefined : cleanName(patch.name);
  await load();
  if (name && state.books.some((b) => b.id !== id && b.name.toLowerCase() === name.toLowerCase())) throw new Error(`There's already a ledger called ${name}`);
  await commit((s) => ({ ...s, books: s.books.map((b) => (b.id === id ? { ...b, ...patch, ...(name ? { name } : {}) } : b)) }));
}

/** Deletes a ledger. Its expenses move to `moveTo`, or are deleted when `moveTo` is null. The last ledger can't be deleted. */
export async function deleteBook(id: string, moveTo: string | null) {
  await load();
  if (state.books.length <= 1) throw new Error("You need at least one ledger");
  if (moveTo === id || (moveTo && !state.books.some((b) => b.id === moveTo))) throw new Error("Pick another ledger to move the expenses to");
  await commit((s) => ({
    ...s,
    books: s.books.filter((b) => b.id !== id),
    expenses: moveTo
      ? s.expenses.map((e) => (e.bookId === id ? { ...e, bookId: moveTo, updatedAt: Date.now() } : e))
      : s.expenses.filter((e) => e.bookId !== id),
  }));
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
