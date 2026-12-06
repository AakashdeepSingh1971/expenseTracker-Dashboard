"use client";

import { useSyncExternalStore } from "react";
import { idbGet, idbSet, requestPersistentStorage } from "./idb";
import { MAX_CATEGORIES, cleanCategoryName, defaultCategories, nextCategoryColor, sameName, type CategoryDef, type EntryKind } from "@/lib/categories";
import { MAX_BOOKS, cleanBookName, defaultBook, deleteCategory as deleteCategoryIn, migrateLedger, nextBookColor, renameCategory as renameCategoryIn, type Book, type LedgerData, type PersonalExpense } from "@/lib/books";

export type { Book, Entry, KindedEntry, LedgerData, MonthBalance, PersonalExpense } from "@/lib/books";
export type { CategoryDef, EntryKind } from "@/lib/categories";

// Personal ledger store: lives only on this device (IndexedDB). It holds every ledger ("book")
// and its expenses. Optional encrypted backup copies it to the server as one ciphertext blob (see backup.ts).

interface LedgerState extends LedgerData {
  loaded: boolean;
  /** True when this browser blocks on-device storage (e.g. some private modes). Data then lives in memory only. */
  storageError: boolean;
}

const KEY = "ledger";
const empty: LedgerState = { version: 3, books: [defaultBook()], expenses: [], credits: [], categories: defaultCategories(), monthlyBudget: null, updatedAt: 0, loaded: false, storageError: false };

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

/** Debits live in `expenses`, credits in `credits`. */
const listKey = (kind: EntryKind) => (kind === "debit" ? "expenses" : "credits");

/** The entries of one kind: debits (money spent) or credits (money received). */
export const entriesOf = (data: Pick<LedgerData, "expenses" | "credits">, kind: EntryKind) => data[listKey(kind)];

export async function addEntry(kind: EntryKind, input: ExpenseInput) {
  const now = Date.now();
  const key = listKey(kind);
  await commit((s) => ({ ...s, [key]: [{ ...input, id: newId(), createdAt: now, updatedAt: now }, ...s[key]] }));
  if (state.expenses.length + state.credits.length === 1) void requestPersistentStorage();
}

export async function updateEntry(kind: EntryKind, id: string, patch: Partial<ExpenseInput>) {
  const key = listKey(kind);
  await commit((s) => ({ ...s, [key]: s[key].map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)) }));
}

export async function removeEntry(kind: EntryKind, id: string) {
  const key = listKey(kind);
  await commit((s) => ({ ...s, [key]: s[key].filter((e) => e.id !== id) }));
}

export async function restoreEntry(kind: EntryKind, entry: PersonalExpense) {
  const key = listKey(kind);
  await commit((s) => ({ ...s, [key]: [entry, ...s[key].filter((e) => e.id !== entry.id)] }));
}

export const addExpense = (input: ExpenseInput) => addEntry("debit", input);
export const updateExpense = (id: string, patch: Partial<ExpenseInput>) => updateEntry("debit", id, patch);

export async function setMonthlyBudget(paise: number | null) {
  await commit((s) => ({ ...s, monthlyBudget: paise }));
}

/** Replaces everything on this device, e.g. when restoring a backup (old backups are upgraded). */
export async function replaceLedger(data: unknown) {
  const { updatedAt: _u, ...next } = migrateLedger(data);
  await commit(() => next);
}

/** Deletes every debit and credit but keeps the ledgers, categories and the budget. */
export async function clearExpenses() {
  await commit((s) => ({ ...s, expenses: [], credits: [] }));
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

/** Deletes a ledger. Its entries (debits and credits) move to `moveTo`, or are deleted when `moveTo` is null. The last ledger can't be deleted. */
export async function deleteBook(id: string, moveTo: string | null) {
  await load();
  if (state.books.length <= 1) throw new Error("You need at least one ledger");
  if (moveTo === id || (moveTo && !state.books.some((b) => b.id === moveTo))) throw new Error("Pick another ledger to move the entries to");
  const now = Date.now();
  const move = (list: PersonalExpense[]) =>
    moveTo ? list.map((e) => (e.bookId === id ? { ...e, bookId: moveTo, updatedAt: now } : e)) : list.filter((e) => e.bookId !== id);
  await commit((s) => ({ ...s, books: s.books.filter((b) => b.id !== id), expenses: move(s.expenses), credits: move(s.credits) }));
}

// ---------- categories (debit) and income sources (credit) ----------

export async function addCategory(kind: EntryKind, name: string) {
  const clean = cleanCategoryName(name);
  await load();
  const list = state.categories[kind];
  if (list.length >= MAX_CATEGORIES) throw new Error(`You can have up to ${MAX_CATEGORIES}`);
  if (list.some((c) => sameName(c.name, clean))) throw new Error(`There's already one called ${clean}`);
  await commit((s) => ({ ...s, categories: { ...s.categories, [kind]: [...s.categories[kind], { name: clean, color: nextCategoryColor(s.categories[kind]) }] } }));
  return clean;
}

/** Renames (every entry using it follows) and/or recolours a category. */
export async function updateCategory(kind: EntryKind, name: string, patch: Partial<CategoryDef>) {
  const apply = (s: LedgerState) => {
    const next = patch.name === undefined ? s : { ...s, ...renameCategoryIn(s, kind, name, patch.name) };
    const finalName = patch.name === undefined ? name : cleanCategoryName(patch.name);
    const { color } = patch;
    if (!color) return next;
    return { ...next, categories: { ...next.categories, [kind]: next.categories[kind].map((c) => (c.name === finalName ? { ...c, color } : c)) } };
  };
  await load();
  apply(state); // throws a readable message (empty or duplicate name) before anything is written
  await commit(apply);
}

/** Deletes a category; its entries move to `moveTo`. */
export async function deleteCategory(kind: EntryKind, name: string, moveTo: string) {
  await load();
  deleteCategoryIn(state, kind, name, moveTo); // throws with a readable message if not allowed
  await commit((s) => ({ ...s, ...deleteCategoryIn(s, kind, name, moveTo) }));
}

// ---------- derived numbers (all computed on the device) ----------

export function expensesInMonth(expenses: PersonalExpense[], month: string) {
  return expenses.filter((e) => e.date.startsWith(month));
}

export function sum(expenses: PersonalExpense[]) {
  return expenses.reduce((a, e) => a + e.amount, 0);
}

export function byCategory(expenses: PersonalExpense[]) {
  const totals = new Map<string, number>();
  for (const e of expenses) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  return [...totals.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
}

export function sortByDateDesc(expenses: PersonalExpense[]) {
  return [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

/** Moves an entry between debits and credits (e.g. it was logged as an expense by mistake), applying `patch`. */
export async function changeEntryKind(from: EntryKind, id: string, patch: ExpenseInput) {
  const to: EntryKind = from === "debit" ? "credit" : "debit";
  await commit((s) => {
    const entry = s[listKey(from)].find((e) => e.id === id);
    if (!entry) return s;
    const moved = { ...entry, ...patch, updatedAt: Date.now() };
    return { ...s, [listKey(from)]: s[listKey(from)].filter((e) => e.id !== id), [listKey(to)]: [moved, ...s[listKey(to)].filter((e) => e.id !== id)] };
  });
}
