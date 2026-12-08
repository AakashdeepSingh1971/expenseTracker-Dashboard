// Ledgers ("books" in code, so they don't clash with the on-device ledger store): separate
// account books such as Home and Shop. Pure functions only, so they can be unit-tested and
// used by both the store and the export code.

import { CATEGORY_NAME_MAX, FALLBACK_CATEGORY, cleanCategoryName, defaultCategories, nextCategoryColor, sameName, type CategoryDef, type CategoryLists, type EntryKind } from "./categories.ts";

export interface Book {
  id: string;
  name: string;
  color: string;
}

/** One ledger line. Debits (money spent) and credits (money received) share this shape;
 *  for a credit, `category` is the income source. */
export interface PersonalExpense {
  id: string;
  bookId: string;
  date: string; // YYYY-MM-DD
  amount: number; // paise, always positive; the list it's in says whether it's Dr or Cr
  category: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export type Entry = PersonalExpense;

/** A deleted debit or credit, kept so the delete reaches other synced devices. */
export interface Tombstone {
  id: string;
  deletedAt: number;
}

export interface LedgerData {
  version: 4;
  books: Book[];
  /** Debits (Dr): money spent. */
  expenses: PersonalExpense[];
  /** Credits (Cr): money received, e.g. salary or money from family. */
  credits: PersonalExpense[];
  /** The person's own spending categories and income sources. */
  categories: CategoryLists;
  monthlyBudget: number | null; // paise, across all ledgers
  updatedAt: number;
  /** Deleted entry ids (sync). Pruned after TOMBSTONE_TTL_MS. */
  deleted: Tombstone[];
  /** Last change to books, categories or monthlyBudget; these sync as one unit. */
  settingsUpdatedAt: number;
}

/** How long a delete is remembered for sync: 180 days. */
export const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** Adds a tombstone per id, keeping the later deletedAt when one exists. */
export function addTombstones(deleted: Tombstone[], ids: string[], now: number): Tombstone[] {
  const byId = new Map(deleted.map((t) => [t.id, t]));
  for (const id of ids) {
    const old = byId.get(id);
    if (!old || old.deletedAt < now) byId.set(id, { id, deletedAt: old ? Math.max(old.deletedAt, now) : now });
  }
  return [...byId.values()];
}

export const removeTombstone = (deleted: Tombstone[], id: string): Tombstone[] => deleted.filter((t) => t.id !== id);

export const pruneTombstones = (deleted: Tombstone[], now: number): Tombstone[] => deleted.filter((t) => now - t.deletedAt <= TOMBSTONE_TTL_MS);

/**
 * Removes every debit and credit. With `tombstone` (sync on) the deletes are recorded so they reach
 * other devices; without it the synced copy keeps its entries, as the Settings page promises.
 */
export function clearEntries<T extends Pick<LedgerData, "expenses" | "credits" | "deleted">>(s: T, now: number, tombstone: boolean): T {
  const deleted = tombstone ? addTombstones(s.deleted, [...s.expenses, ...s.credits].map((e) => e.id), now) : s.deleted;
  return { ...s, expenses: [], credits: [], deleted };
}

type SettingsPart = Pick<LedgerData, "books" | "categories" | "monthlyBudget">;

/** True when a change replaced the ledgers, categories or budget (the store never mutates them in place). */
export const settingsChanged = (a: SettingsPart, b: SettingsPart): boolean => a.books !== b.books || a.categories !== b.categories || a.monthlyBudget !== b.monthlyBudget;

export const DEFAULT_BOOK_ID = "personal";
export const MAX_BOOKS = 20;
export const BOOK_NAME_MAX = 40;

/** Square swatches in the UI (categories use round dots), chosen to stay apart from each other. */
export const BOOK_COLORS = ["#64748B", "#F97316", "#0EA5E9", "#22C55E", "#A855F7", "#EAB308", "#EC4899", "#14B8A6"] as const;

export const defaultBook = (): Book => ({ id: DEFAULT_BOOK_ID, name: "Personal", color: BOOK_COLORS[0] });

/** Trims, collapses runs of whitespace and caps the length. Throws on an empty name. */
export function cleanBookName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ").slice(0, BOOK_NAME_MAX);
  if (!n) throw new Error("Give the ledger a name");
  return n;
}

/** Next colour for a new ledger: the first one not in use, else cycle. */
export function nextBookColor(books: Book[]): string {
  const used = new Set(books.map((b) => b.color));
  return BOOK_COLORS.find((c) => !used.has(c)) ?? BOOK_COLORS[books.length % BOOK_COLORS.length];
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null;

/**
 * Turns whatever is on disk (or in a restored backup) into a valid version 4 ledger.
 * Version 1 had no ledgers: everything moves into "Personal". Version 2 had no credits or custom
 * categories: it gets the default lists. Orphaned entries go to the first ledger, and an entry whose
 * category isn't in the list gets that category added back, so nothing is relabelled or lost.
 */
export function migrateLedger(raw: unknown): LedgerData {
  const src: Raw = isObj(raw) ? raw : {};

  const books: Book[] = [];
  const seen = new Set<string>();
  for (const b of Array.isArray(src.books) ? src.books : []) {
    if (!isObj(b) || typeof b.id !== "string" || !b.id || seen.has(b.id) || typeof b.name !== "string" || !b.name.trim()) continue;
    seen.add(b.id);
    books.push({ id: b.id, name: b.name.trim().slice(0, BOOK_NAME_MAX), color: typeof b.color === "string" ? b.color : BOOK_COLORS[0] });
  }
  if (books.length === 0) books.push(defaultBook());
  const fallback = books[0].id;

  const cats = isObj(src.categories) ? src.categories : {};
  const defaults = defaultCategories();
  const categories: CategoryLists = { debit: readCategories(cats.debit) ?? defaults.debit, credit: readCategories(cats.credit) ?? defaults.credit };

  const readEntries = (list: unknown, kind: keyof CategoryLists): PersonalExpense[] => {
    const known = categories[kind];
    const out: PersonalExpense[] = [];
    for (const e of Array.isArray(list) ? list : []) {
      if (!isObj(e) || typeof e.id !== "string" || typeof e.date !== "string" || typeof e.amount !== "number") continue;
      const wanted = (typeof e.category === "string" ? e.category.trim() : "") || FALLBACK_CATEGORY;
      let match = known.find((c) => sameName(c.name, wanted));
      if (!match) {
        match = { name: wanted.slice(0, CATEGORY_NAME_MAX), color: nextCategoryColor(known) };
        known.push(match);
      }
      out.push({
        id: e.id,
        bookId: typeof e.bookId === "string" && seen.has(e.bookId) ? e.bookId : fallback,
        date: e.date,
        amount: e.amount,
        category: match.name,
        note: typeof e.note === "string" ? e.note : "",
        createdAt: typeof e.createdAt === "number" ? e.createdAt : 0,
        updatedAt: typeof e.updatedAt === "number" ? e.updatedAt : 0,
      });
    }
    return out;
  };

  const deleted = new Map<string, Tombstone>();
  for (const t of Array.isArray(src.deleted) ? src.deleted : []) {
    if (!isObj(t) || typeof t.id !== "string" || typeof t.deletedAt !== "number") continue;
    const old = deleted.get(t.id);
    if (!old || old.deletedAt < t.deletedAt) deleted.set(t.id, { id: t.id, deletedAt: t.deletedAt });
  }

  return {
    version: 4,
    books,
    expenses: readEntries(src.expenses, "debit"),
    credits: readEntries(src.credits, "credit"),
    categories,
    monthlyBudget: typeof src.monthlyBudget === "number" ? src.monthlyBudget : null,
    updatedAt: typeof src.updatedAt === "number" ? src.updatedAt : 0,
    deleted: [...deleted.values()],
    // Data from before sync has no settings time: use the last change to the ledger, so a device
    // that was really used beats a fresh install (0) and usually an older backup.
    settingsUpdatedAt: typeof src.settingsUpdatedAt === "number" ? src.settingsUpdatedAt : typeof src.updatedAt === "number" ? src.updatedAt : 0,
  };
}

/** A stored category list, cleaned; undefined when missing or empty so the defaults are used. */
function readCategories(list: unknown): CategoryDef[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: CategoryDef[] = [];
  for (const c of list) {
    if (!isObj(c) || typeof c.name !== "string") continue;
    const name = c.name.trim().replace(/\s+/g, " ").slice(0, CATEGORY_NAME_MAX);
    if (!name || out.some((o) => sameName(o.name, name))) continue;
    out.push({ name, color: typeof c.color === "string" ? c.color : nextCategoryColor(out) });
  }
  return out.length ? out : undefined;
}

/**
 * A month's running balance with carry-forward: what was left at the start of the month
 * (brought forward), the month's credits and debits, and what's left at the end (carried forward).
 * Tracking starts in the month of the first credit. Spending logged before any income was recorded
 * is left out, so someone who only tracked expenses doesn't start deep in the negative.
 * Returns null when there are no credits yet, or the month is before the first one.
 */
export function monthBalance(debits: Pick<PersonalExpense, "date" | "amount">[], credits: Pick<PersonalExpense, "date" | "amount">[], month: string) {
  let since = "";
  for (const c of credits) {
    const m = c.date.slice(0, 7);
    if (!since || m < since) since = m;
  }
  if (!since || month < since) return null;
  let opening = 0;
  let credit = 0;
  let debit = 0;
  for (const c of credits) {
    const m = c.date.slice(0, 7);
    if (m < month) opening += c.amount;
    else if (m === month) credit += c.amount;
  }
  for (const d of debits) {
    const m = d.date.slice(0, 7);
    if (m < since) continue;
    if (m < month) opening -= d.amount;
    else if (m === month) debit += d.amount;
  }
  return { since, opening, credit, debit, closing: opening + credit - debit };
}

export type MonthBalance = NonNullable<ReturnType<typeof monthBalance>>;

/** One row per ledger (in ledger order, empty ones included) plus the grand total. */
export function subtotalsByBook(expenses: Pick<PersonalExpense, "bookId" | "amount">[], books: Book[]) {
  const totals = new Map(books.map((b) => [b.id, { total: 0, count: 0 }]));
  for (const e of expenses) {
    const t = totals.get(e.bookId);
    if (t) {
      t.total += e.amount;
      t.count += 1;
    }
  }
  const rows = books.map((book) => ({ book, ...totals.get(book.id)! }));
  return { rows, total: rows.reduce((a, r) => a + r.total, 0) };
}

/** Splits already-sorted rows into ledger groups (ledger order), keeping each group's row order. */
export function groupByBook<T extends Pick<PersonalExpense, "bookId" | "amount">>(rows: T[], books: Book[]) {
  return books
    .map((book) => {
      const mine = rows.filter((r) => r.bookId === book.id);
      return { book, rows: mine, total: mine.reduce((a, r) => a + r.amount, 0) };
    })
    .filter((g) => g.rows.length > 0);
}

/** Excel sheet names: max 31 characters, none of []:*?/\ , and unique within the workbook. */
export function sanitizeSheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[[\]:*?/\\]/g, "").trim().slice(0, 31) || "Ledger";
  let out = base;
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`;
  used.add(out.toLowerCase());
  return out;
}

// ---------- categories (pure; the store wraps these) ----------

type CategoryState = Pick<LedgerData, "expenses" | "credits" | "categories">;
type Kind = keyof CategoryLists;
const listOf = (kind: Kind) => (kind === "debit" ? "expenses" : "credits");

/** Renames a category and every entry that uses it. Throws if the new name is taken by another category. */
export function renameCategory(s: CategoryState, kind: Kind, from: string, to: string, now = Date.now()): CategoryState {
  const name = cleanCategoryName(to);
  if (name === from) return s;
  if (s.categories[kind].some((c) => c.name !== from && sameName(c.name, name))) throw new Error(`There's already one called ${name}`);
  const key = listOf(kind);
  return {
    ...s,
    categories: { ...s.categories, [kind]: s.categories[kind].map((c) => (c.name === from ? { ...c, name } : c)) },
    [key]: s[key].map((e) => (e.category === from ? { ...e, category: name, updatedAt: now } : e)),
  };
}

/** Deletes a category; its entries move to `moveTo`. The last category in a list can't be deleted. */
export function deleteCategory(s: CategoryState, kind: Kind, name: string, moveTo: string, now = Date.now()): CategoryState {
  const list = s.categories[kind];
  if (list.length <= 1) throw new Error("Keep at least one");
  if (moveTo === name || !list.some((c) => c.name === moveTo)) throw new Error("Pick another one to move the entries to");
  const key = listOf(kind);
  return {
    ...s,
    categories: { ...s.categories, [kind]: list.filter((c) => c.name !== name) },
    [key]: s[key].map((e) => (e.category === name ? { ...e, category: moveTo, updatedAt: now } : e)),
  };
}

// ---------- mixed debit + credit lists ----------

/** An entry tagged with the list it came from, for views that show debits and credits together. */
export type KindedEntry = PersonalExpense & { kind: EntryKind };

export const tagKind = (list: PersonalExpense[], kind: EntryKind): KindedEntry[] => list.map((e) => ({ ...e, kind }));

/** Credits count up, debits count down. */
export const signedAmount = (e: Pick<KindedEntry, "kind" | "amount">) => (e.kind === "credit" ? e.amount : -e.amount);

/** Money in, money out and the difference for a mixed list. */
export function flowTotals(rows: Pick<KindedEntry, "kind" | "amount">[]) {
  let credit = 0;
  let debit = 0;
  for (const r of rows) {
    if (r.kind === "credit") credit += r.amount;
    else debit += r.amount;
  }
  return { credit, debit, net: credit - debit };
}
