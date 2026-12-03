// Ledgers ("books" in code, so they don't clash with the on-device ledger store): separate
// account books such as Home and Shop. Pure functions only, so they can be unit-tested and
// used by both the store and the export code.

import { isCategory, type Category } from "./categories.ts";

export interface Book {
  id: string;
  name: string;
  color: string;
}

export interface PersonalExpense {
  id: string;
  bookId: string;
  date: string; // YYYY-MM-DD
  amount: number; // paise
  category: Category;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface LedgerData {
  version: 2;
  books: Book[];
  expenses: PersonalExpense[];
  monthlyBudget: number | null; // paise, across all ledgers
  updatedAt: number;
}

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
 * Turns whatever is on disk (or in a restored backup) into a valid version 2 ledger.
 * Version 1 had no ledgers: everything moves into "Personal". Orphaned expenses go to the first ledger.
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

  const expenses: PersonalExpense[] = [];
  for (const e of Array.isArray(src.expenses) ? src.expenses : []) {
    if (!isObj(e) || typeof e.id !== "string" || typeof e.date !== "string" || typeof e.amount !== "number") continue;
    expenses.push({
      id: e.id,
      bookId: typeof e.bookId === "string" && seen.has(e.bookId) ? e.bookId : fallback,
      date: e.date,
      amount: e.amount,
      category: typeof e.category === "string" && isCategory(e.category) ? e.category : "Other",
      note: typeof e.note === "string" ? e.note : "",
      createdAt: typeof e.createdAt === "number" ? e.createdAt : 0,
      updatedAt: typeof e.updatedAt === "number" ? e.updatedAt : 0,
    });
  }

  return {
    version: 2,
    books,
    expenses,
    monthlyBudget: typeof src.monthlyBudget === "number" ? src.monthlyBudget : null,
    updatedAt: typeof src.updatedAt === "number" ? src.updatedAt : 0,
  };
}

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
