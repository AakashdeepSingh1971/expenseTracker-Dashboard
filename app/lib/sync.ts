// Merging two copies of the personal ledger (this device's and the synced one). Pure, so it can
// be unit-tested and gives every device the same answer whichever side it calls "local".
// Rules (docs/superpowers/specs/2026-12-08-ledger-sync-design.md, section 3):
// newest copy of each entry wins as a whole; a delete wins only over older edits; ledgers,
// categories and budget travel as one unit; the result is repaired like any loaded ledger.

import { migrateLedger, type LedgerData, type PersonalExpense, type Tombstone } from "./books.ts";

type Kind = "debit" | "credit";
type Kinded = { kind: Kind; entry: PersonalExpense };

/** Fixed field order, so entries built in different places (store, migration) compare equal. */
const canonEntry = (k: Kinded) => {
  const e = k.entry;
  return JSON.stringify([k.kind, e.id, e.bookId, e.date, e.amount, e.category, e.note, e.createdAt, e.updatedAt]);
};

const canonSettings = (d: LedgerData) =>
  JSON.stringify([
    d.books.map((b) => [b.id, b.name, b.color]),
    d.categories.debit.map((c) => [c.name, c.color]),
    d.categories.credit.map((c) => [c.name, c.color]),
    d.monthlyBudget,
  ]);

function entriesOf(d: LedgerData): Kinded[] {
  return [...d.expenses.map((entry) => ({ kind: "debit" as const, entry })), ...d.credits.map((entry) => ({ kind: "credit" as const, entry }))];
}

/** Newer updatedAt wins; on a tie the larger canonical form, so the choice doesn't depend on argument order. */
function newer(a: Kinded, b: Kinded): Kinded {
  if (a.entry.updatedAt !== b.entry.updatedAt) return a.entry.updatedAt > b.entry.updatedAt ? a : b;
  return canonEntry(a) >= canonEntry(b) ? a : b;
}

export function mergeLedgers(local: LedgerData, remote: LedgerData): LedgerData {
  // 1. Entries: one per id across both lists; the winner's list (debit or credit) comes with it.
  const byId = new Map<string, Kinded>();
  for (const k of [...entriesOf(local), ...entriesOf(remote)]) {
    const seen = byId.get(k.entry.id);
    byId.set(k.entry.id, seen ? newer(seen, k) : k);
  }

  // 2. Tombstones: union, later deletedAt per id. A delete removes only an entry last edited before it.
  const tombs = new Map<string, Tombstone>();
  for (const t of [...local.deleted, ...remote.deleted]) {
    const seen = tombs.get(t.id);
    if (!seen || t.deletedAt > seen.deletedAt) tombs.set(t.id, t);
  }
  const kept = [...byId.values()].filter((k) => {
    const t = tombs.get(k.entry.id);
    return !t || t.deletedAt <= k.entry.updatedAt;
  });
  kept.sort((a, b) => b.entry.createdAt - a.entry.createdAt || (a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0));

  // 3. Settings as one unit.
  const s =
    local.settingsUpdatedAt !== remote.settingsUpdatedAt
      ? local.settingsUpdatedAt > remote.settingsUpdatedAt
        ? local
        : remote
      : canonSettings(local) >= canonSettings(remote)
        ? local
        : remote;

  // 4. Repair (unknown category added back, unknown ledger → first ledger). 5. updatedAt = max.
  return migrateLedger({
    version: 4,
    books: s.books,
    categories: s.categories,
    monthlyBudget: s.monthlyBudget,
    settingsUpdatedAt: s.settingsUpdatedAt,
    expenses: kept.filter((k) => k.kind === "debit").map((k) => k.entry),
    credits: kept.filter((k) => k.kind === "credit").map((k) => k.entry),
    deleted: [...tombs.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  });
}

/** Same content: entries (with their list), tombstones and settings. Ignores list order and the top-level updatedAt. */
export function sameLedger(a: LedgerData, b: LedgerData): boolean {
  const canon = (d: LedgerData) =>
    JSON.stringify([
      entriesOf(d).map(canonEntry).sort(),
      d.deleted.map((t) => `${t.id}:${t.deletedAt}`).sort(),
      canonSettings(d),
      d.settingsUpdatedAt,
    ]);
  return canon(a) === canon(b);
}

export const entryCount = (d: Pick<LedgerData, "expenses" | "credits">): number => d.expenses.length + d.credits.length;
