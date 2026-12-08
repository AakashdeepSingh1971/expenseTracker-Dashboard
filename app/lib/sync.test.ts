import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLedger, type LedgerData, type PersonalExpense } from "./books.ts";
import { entryCount, mergeLedgers, sameLedger } from "./sync.ts";

const home = { id: "home", name: "Home", color: "#0EA5E9" };
const shop = { id: "shop", name: "Shop", color: "#F97316" };

const e = (id: string, updatedAt: number, extra: Partial<PersonalExpense> = {}): PersonalExpense => ({
  id,
  bookId: "home",
  date: "2026-12-01",
  amount: 100,
  category: "Food",
  note: "",
  createdAt: 1,
  updatedAt,
  ...extra,
});

/** A valid v4 ledger from a partial one. */
const ledger = (p: Partial<LedgerData> = {}): LedgerData => migrateLedger({ version: 4, books: [home], expenses: [], credits: [], monthlyBudget: null, settingsUpdatedAt: 0, ...p });

const has = (d: LedgerData, id: string) => [...d.expenses, ...d.credits].some((x) => x.id === id);

const pairs: [string, LedgerData, LedgerData][] = [
  ["disjoint adds", ledger({ expenses: [e("a", 1)] }), ledger({ expenses: [e("b", 2)] })],
  ["same id edited on both", ledger({ expenses: [e("a", 5, { amount: 1 })] }), ledger({ expenses: [e("a", 7, { amount: 2 })] })],
  ["delete vs edit", ledger({ expenses: [e("a", 5)] }), ledger({ deleted: [{ id: "a", deletedAt: 6 }] })],
];

test("merge is commutative", () => {
  for (const [name, a, b] of pairs) assert.ok(sameLedger(mergeLedgers(a, b), mergeLedgers(b, a)), name);
});

test("merge is idempotent", () => {
  for (const [name, a, b] of pairs) {
    assert.ok(sameLedger(mergeLedgers(a, a), a), `${name}: a+a`);
    const ab = mergeLedgers(a, b);
    assert.ok(sameLedger(mergeLedgers(ab, b), ab), `${name}: merging the same remote twice`);
  }
});

test("entries added on both devices both survive", () => {
  const out = mergeLedgers(ledger({ expenses: [e("a", 1)] }), ledger({ credits: [e("b", 2)] }));
  assert.ok(has(out, "a") && has(out, "b"));
  assert.equal(entryCount(out), 2);
});

test("newer edit of the same entry wins as a whole", () => {
  const out = mergeLedgers(ledger({ expenses: [e("a", 5, { amount: 1, note: "old" })] }), ledger({ expenses: [e("a", 9, { amount: 2, note: "new" })] }));
  assert.equal(out.expenses.length, 1);
  assert.equal(out.expenses[0].amount, 2);
  assert.equal(out.expenses[0].note, "new");
});

test("equal updatedAt picks the same copy in both directions", () => {
  const a = ledger({ expenses: [e("a", 5, { note: "phone" })] });
  const b = ledger({ expenses: [e("a", 5, { note: "ipad" })] });
  assert.equal(mergeLedgers(a, b).expenses[0].note, mergeLedgers(b, a).expenses[0].note);
});

test("delete newer than the entry's last edit removes it", () => {
  const out = mergeLedgers(ledger({ expenses: [e("a", 5)] }), ledger({ deleted: [{ id: "a", deletedAt: 6 }] }));
  assert.equal(has(out, "a"), false);
  assert.deepEqual(out.deleted, [{ id: "a", deletedAt: 6 }]);
});

test("edit newer than the delete keeps it", () => {
  const out = mergeLedgers(ledger({ expenses: [e("a", 9)] }), ledger({ deleted: [{ id: "a", deletedAt: 6 }] }));
  assert.ok(has(out, "a"));
});

test("kind change on one device + edit on another keeps the entry", () => {
  const out = mergeLedgers(ledger({ credits: [e("x", 20, { category: "Salary" })] }), ledger({ expenses: [e("x", 10)] }));
  assert.equal(out.credits.filter((c) => c.id === "x").length, 1);
  assert.equal(out.expenses.some((c) => c.id === "x"), false);
  assert.deepEqual(out.deleted, []);
});

test("delete then undo on one device brings the entry back on the other", () => {
  const out = mergeLedgers(ledger({ expenses: [e("x", 30)] }), ledger({ deleted: [{ id: "x", deletedAt: 20 }] }));
  assert.ok(has(out, "x"));
});

test("settings come whole from the side with the newer settingsUpdatedAt", () => {
  const a = ledger({ books: [home], monthlyBudget: 100, settingsUpdatedAt: 5 });
  const b = ledger({ books: [home, shop], monthlyBudget: 900, settingsUpdatedAt: 8 });
  const out = mergeLedgers(a, b);
  assert.deepEqual(out.books.map((x) => x.id), ["home", "shop"]);
  assert.equal(out.monthlyBudget, 900);
  assert.equal(out.settingsUpdatedAt, 8);
});

test("entry under a category the winning settings dropped gets the category added back", () => {
  const renamed = ledger({ categories: { debit: [{ name: "Groceries", color: "#000" }], credit: [{ name: "Salary", color: "#111" }] }, settingsUpdatedAt: 9 });
  const other = ledger({ expenses: [e("a", 3, { category: "Food" })], settingsUpdatedAt: 1 });
  const out = mergeLedgers(renamed, other);
  assert.ok(has(out, "a"));
  assert.equal(out.expenses[0].category, "Food");
  assert.ok(out.categories.debit.some((c) => c.name === "Food"));
  assert.ok(out.categories.debit.some((c) => c.name === "Groceries"));
});

test("entry pointing to a ledger the winning settings deleted moves to the first ledger", () => {
  const a = ledger({ books: [home], settingsUpdatedAt: 9 });
  const b = ledger({ books: [home, shop], expenses: [e("a", 3, { bookId: "shop" })], settingsUpdatedAt: 1 });
  assert.equal(mergeLedgers(a, b).expenses[0].bookId, "home");
});

test("v3 remote merges with v4 local without losing either side", () => {
  const remote = migrateLedger({ version: 3, books: [home], expenses: [e("old", 1)], credits: [], monthlyBudget: null, updatedAt: 1 });
  const local = ledger({ expenses: [e("new", 2)], deleted: [{ id: "gone", deletedAt: 2 }] });
  const out = mergeLedgers(local, remote);
  assert.ok(has(out, "old") && has(out, "new"));
  assert.deepEqual(out.deleted, [{ id: "gone", deletedAt: 2 }]);
});

test("updatedAt is the max of both", () => {
  assert.equal(mergeLedgers(ledger({ updatedAt: 3 }), ledger({ updatedAt: 8 })).updatedAt, 8);
});

test("sameLedger ignores list order and top-level updatedAt", () => {
  const a = ledger({ expenses: [e("a", 1), e("b", 1)], updatedAt: 1 });
  const b = ledger({ expenses: [e("b", 1), e("a", 1)], updatedAt: 99 });
  assert.ok(sameLedger(a, b));
  assert.equal(sameLedger(a, ledger({ expenses: [e("a", 1)] })), false);
});

test("a fresh device never beats a real device's ledgers and budget (v3 data has no settingsUpdatedAt)", () => {
  const goa = { id: "goa", name: "Goa trip", color: "#22C55E" };
  const real = migrateLedger({ version: 3, books: [home, goa], expenses: [e("e1", 5, { bookId: "goa" })], monthlyBudget: 20000, updatedAt: 1_700_000_000_000 });
  const fresh = migrateLedger(undefined);
  for (const out of [mergeLedgers(real, fresh), mergeLedgers(fresh, real)]) {
    assert.deepEqual(out.books.map((b) => b.id), ["home", "goa"]);
    assert.equal(out.monthlyBudget, 20000);
    assert.equal(out.expenses[0].bookId, "goa");
  }
});

test("a local device with newer changes beats an older manual backup's settings", () => {
  const shopBook = { id: "shop", name: "Shop", color: "#F97316" };
  const backup = migrateLedger({ version: 3, books: [home], monthlyBudget: null, updatedAt: 100 });
  const local = migrateLedger({ version: 3, books: [home, shopBook], monthlyBudget: 5000, updatedAt: 200 });
  assert.deepEqual(mergeLedgers(local, backup).books.map((b) => b.id), ["home", "shop"]);
});
