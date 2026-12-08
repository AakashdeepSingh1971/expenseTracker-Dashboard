import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BOOK_ID, TOMBSTONE_TTL_MS, addTombstones, clearEntries, pruneTombstones, removeTombstone, settingsChanged, cleanBookName, deleteCategory, flowTotals, signedAmount, groupByBook, migrateLedger, monthBalance, renameCategory, sanitizeSheetName, subtotalsByBook, type Book, type PersonalExpense } from "./books.ts";

const exp = (id: string, bookId: string, amount: number, date = "2026-12-01"): PersonalExpense => ({
  id,
  bookId,
  amount,
  date,
  category: "Food",
  note: "",
  createdAt: 1,
  updatedAt: 1,
});

const home: Book = { id: "home", name: "Home", color: "#0EA5E9" };
const shop: Book = { id: "shop", name: "Shop", color: "#F97316" };

test("a version 1 ledger moves every expense into a default 'Personal' ledger", () => {
  const v1 = {
    version: 1,
    monthlyBudget: 500000,
    updatedAt: 5,
    expenses: [{ id: "a", date: "2026-12-01", amount: 100, category: "Food", note: "x", createdAt: 1, updatedAt: 1 }],
  };
  const out = migrateLedger(v1);
  assert.equal(out.version, 4);
  assert.equal(out.books.length, 1);
  assert.equal(out.books[0].id, DEFAULT_BOOK_ID);
  assert.equal(out.books[0].name, "Personal");
  assert.equal(out.expenses[0].bookId, DEFAULT_BOOK_ID);
  assert.equal(out.monthlyBudget, 500000);
});

test("empty or missing data becomes one empty ledger", () => {
  for (const raw of [undefined, null, {}, { version: 1 }]) {
    const out = migrateLedger(raw);
    assert.equal(out.books.length, 1);
    assert.deepEqual(out.expenses, []);
    assert.equal(out.monthlyBudget, null);
  }
});

test("expenses pointing at a deleted ledger are moved to the first ledger", () => {
  const out = migrateLedger({ version: 2, books: [home, shop], expenses: [exp("a", "gone", 100), exp("b", "shop", 200)], monthlyBudget: null });
  assert.equal(out.expenses.find((e) => e.id === "a")!.bookId, "home");
  assert.equal(out.expenses.find((e) => e.id === "b")!.bookId, "shop");
});

test("junk book entries are dropped and duplicate ids kept once", () => {
  const out = migrateLedger({ version: 2, books: [home, { id: "", name: "x" }, { nope: 1 }, home], expenses: [], monthlyBudget: null });
  assert.deepEqual(out.books.map((b) => b.id), ["home"]);
});

test("subtotals follow ledger order, include empty ledgers, and add up to the grand total", () => {
  const { rows, total } = subtotalsByBook([exp("a", "shop", 300), exp("b", "home", 100), exp("c", "shop", 50)], [home, shop]);
  assert.deepEqual(
    rows.map((r) => [r.book.id, r.total, r.count]),
    [
      ["home", 100, 1],
      ["shop", 350, 2],
    ],
  );
  assert.equal(total, 450);
  assert.equal(subtotalsByBook([], [home]).rows[0].total, 0);
});

test("groupByBook keeps row order inside each group and skips empty ledgers", () => {
  const groups = groupByBook([exp("a", "shop", 300), exp("b", "home", 100), exp("c", "shop", 50)], [home, shop, { id: "x", name: "Empty", color: "#000" }]);
  assert.deepEqual(groups.map((g) => g.book.id), ["home", "shop"]);
  assert.deepEqual(groups[1].rows.map((r) => r.id), ["a", "c"]);
  assert.equal(groups[1].total, 350);
});

test("ledger names keep every letter, collapse whitespace and reject blanks", () => {
  assert.equal(cleanBookName("  Shop   expenses\t"), "Shop expenses");
  assert.equal(cleanBookName("Sassy's stuff"), "Sassy's stuff");
  assert.equal(cleanBookName("x".repeat(60)).length, 40);
  assert.throws(() => cleanBookName("   "), /name/);
});

test("Excel sheet names are cleaned, shortened and made unique", () => {
  const used = new Set<string>();
  assert.equal(sanitizeSheetName("Shop / Main: [2026]?", used), "Shop  Main 2026");
  assert.equal(sanitizeSheetName("Shop / Main: [2026]?", used), "Shop  Main 2026 (2)");
  assert.equal(sanitizeSheetName("A".repeat(40), used).length, 31);
  assert.equal(sanitizeSheetName("   ", used), "Ledger");
});

// ---------- version 3: credits, categories, carry-forward ----------

test("a version 2 ledger gets empty credits and the default category lists", () => {
  const out = migrateLedger({ version: 2, books: [home], expenses: [exp("a", "home", 100)], monthlyBudget: null });
  assert.equal(out.version, 4);
  assert.deepEqual(out.credits, []);
  assert.ok(out.categories.debit.some((c) => c.name === "Food"));
  assert.ok(out.categories.credit.some((c) => c.name === "Salary"));
  assert.equal(out.expenses[0].category, "Food");
});

test("an entry with a category missing from the list keeps it (added back), not relabelled", () => {
  const out = migrateLedger({
    version: 3,
    books: [home],
    categories: { debit: [{ name: "Food", color: "#000" }], credit: [{ name: "Salary", color: "#111" }] },
    expenses: [{ ...exp("a", "home", 100), category: "Petrol" }, { ...exp("b", "home", 100), category: "food" }],
    credits: [{ ...exp("c", "home", 500), category: "" }],
  });
  assert.equal(out.expenses[0].category, "Petrol");
  assert.equal(out.expenses[1].category, "Food"); // matched case-insensitively
  assert.ok(out.categories.debit.some((c) => c.name === "Petrol"));
  assert.equal(out.credits[0].category, "Other");
  assert.ok(out.categories.credit.some((c) => c.name === "Other"));
});

test("duplicate and blank category names in storage are dropped", () => {
  const out = migrateLedger({ categories: { debit: [{ name: "Food", color: "#1" }, { name: " food ", color: "#2" }, { name: "  " }, 5], credit: [] } });
  assert.deepEqual(out.categories.debit.map((c) => c.name), ["Food"]);
  assert.ok(out.categories.credit.length > 0); // empty list falls back to defaults
});

const cr = (amount: number, date: string) => ({ amount, date });

test("balance: salary 10000 + mom 2000 = 12000 in, spending comes off it", () => {
  const b = monthBalance([cr(300000, "2026-12-05")], [cr(1000000, "2026-12-01"), cr(200000, "2026-12-02")], "2026-12");
  assert.deepEqual(b, { since: "2026-12", opening: 0, credit: 1200000, debit: 300000, closing: 900000 });
});

test("balance: what's left carries forward into the next month", () => {
  const debits = [cr(300000, "2026-11-10"), cr(100000, "2026-12-03")];
  const credits = [cr(1200000, "2026-11-01"), cr(1000000, "2026-12-01")];
  const nov = monthBalance(debits, credits, "2026-11")!;
  const dec = monthBalance(debits, credits, "2026-12")!;
  assert.equal(nov.closing, 900000);
  assert.equal(dec.opening, nov.closing);
  assert.equal(dec.closing, 900000 + 1000000 - 100000);
});

test("balance: spending before the first credit is ignored; no credits means no balance", () => {
  const debits = [cr(999999, "2026-06-01"), cr(100, "2026-12-01")];
  assert.equal(monthBalance(debits, [], "2026-12"), null);
  const b = monthBalance(debits, [cr(1000, "2026-11-15")], "2026-12")!;
  assert.equal(b.opening, 1000);
  assert.equal(b.closing, 900);
  assert.equal(monthBalance(debits, [cr(1000, "2026-11-15")], "2026-10"), null);
});

test("balance can go negative when spending passes income", () => {
  const b = monthBalance([cr(5000, "2026-12-02")], [cr(1000, "2026-12-01")], "2026-12")!;
  assert.equal(b.closing, -4000);
});

const catState = () => ({
  expenses: [exp("a", "home", 100), { ...exp("b", "home", 200), category: "Bills" }],
  credits: [{ ...exp("c", "home", 500), category: "Salary" }],
  categories: { debit: [{ name: "Food", color: "#1" }, { name: "Bills", color: "#2" }], credit: [{ name: "Salary", color: "#3" }] },
});

test("renaming a category renames it on every entry of that kind only", () => {
  const s = renameCategory(catState(), "debit", "Food", "  Eating   out ", 9);
  assert.deepEqual(s.categories.debit.map((c) => c.name), ["Eating out", "Bills"]);
  assert.equal(s.expenses[0].category, "Eating out");
  assert.equal(s.expenses[0].updatedAt, 9);
  assert.equal(s.expenses[1].category, "Bills");
  assert.equal(s.credits[0].category, "Salary");
  assert.throws(() => renameCategory(catState(), "debit", "Food", "bills"), /already/);
  assert.throws(() => renameCategory(catState(), "debit", "Food", "   "), /name/);
});

test("deleting a category moves its entries; the last one can't be deleted", () => {
  const s = deleteCategory(catState(), "debit", "Food", "Bills");
  assert.deepEqual(s.categories.debit.map((c) => c.name), ["Bills"]);
  assert.ok(s.expenses.every((e) => e.category === "Bills"));
  assert.throws(() => deleteCategory(catState(), "credit", "Salary", "Salary"), /at least one/);
  assert.throws(() => deleteCategory(catState(), "debit", "Food", "Nope"), /another/);
});

test("flow totals: credits in, debits out, net is the difference", () => {
  const rows = [{ kind: "credit" as const, amount: 1000000 }, { kind: "credit" as const, amount: 200000 }, { kind: "debit" as const, amount: 300000 }];
  assert.deepEqual(flowTotals(rows), { credit: 1200000, debit: 300000, net: 900000 });
  assert.equal(signedAmount(rows[2]), -300000);
});

// ---------- version 4: tombstones and settings time (sync) ----------

test("a version 3 ledger upgrades to version 4 with no tombstones and settingsUpdatedAt 0", () => {
  const out = migrateLedger({ version: 3, books: [home], expenses: [], credits: [], monthlyBudget: null });
  assert.equal(out.version, 4);
  assert.deepEqual(out.deleted, []);
  assert.equal(out.settingsUpdatedAt, 0);
});

test("migrateLedger keeps valid tombstones and drops junk", () => {
  const out = migrateLedger({ version: 4, books: [home], deleted: [{ id: "a", deletedAt: 5 }, { id: "a", deletedAt: 9 }, { id: 7 }, null, { id: "b", deletedAt: "x" }], settingsUpdatedAt: 42 });
  assert.deepEqual(out.deleted, [{ id: "a", deletedAt: 9 }]);
  assert.equal(out.settingsUpdatedAt, 42);
});

test("addTombstones keeps the later deletedAt and adds new ids", () => {
  const out = addTombstones([{ id: "a", deletedAt: 10 }], ["a", "b"], 5);
  assert.equal(out.length, 2);
  assert.deepEqual(out.find((t) => t.id === "a"), { id: "a", deletedAt: 10 });
  assert.deepEqual(out.find((t) => t.id === "b"), { id: "b", deletedAt: 5 });
});

test("removeTombstone drops only that id", () => {
  assert.deepEqual(removeTombstone([{ id: "a", deletedAt: 1 }, { id: "b", deletedAt: 2 }], "a"), [{ id: "b", deletedAt: 2 }]);
});

test("pruneTombstones drops tombstones older than 180 days", () => {
  assert.equal(TOMBSTONE_TTL_MS, 180 * 24 * 60 * 60 * 1000);
  const now = TOMBSTONE_TTL_MS + 100;
  assert.deepEqual(pruneTombstones([{ id: "old", deletedAt: 99 }, { id: "new", deletedAt: 100 }], now), [{ id: "new", deletedAt: 100 }]);
});

test("settingsChanged is true only when books, categories or budget objects change", () => {
  const base = migrateLedger({ version: 3, books: [home] });
  assert.equal(settingsChanged(base, { ...base }), false);
  assert.equal(settingsChanged(base, { ...base, books: [...base.books] }), true);
  assert.equal(settingsChanged(base, { ...base, categories: { ...base.categories } }), true);
  assert.equal(settingsChanged(base, { ...base, monthlyBudget: 100 }), true);
});

test("clearEntries tombstones every entry only when asked to (sync on)", () => {
  const s = migrateLedger({ version: 4, books: [home], expenses: [exp("a", "home", 1)], credits: [exp("b", "home", 2)] });
  const synced = clearEntries(s, 50, true);
  assert.deepEqual([synced.expenses, synced.credits], [[], []]);
  assert.deepEqual(synced.deleted.map((t) => t.id).sort(), ["a", "b"]);
  const local = clearEntries(s, 50, false);
  assert.deepEqual([local.expenses, local.credits, local.deleted], [[], [], []]);
});
