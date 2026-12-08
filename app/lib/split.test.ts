import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBalances, splitEqually, suggestSettlements, sharesTotal } from "./split.ts";

test("splitEqually keeps every paisa", () => {
  const s = splitEqually(1000, ["a", "b", "c"]);
  assert.equal(sharesTotal(s), 1000);
  assert.deepEqual(s, { a: 334, b: 333, c: 333 });
});

test("splitEqually rejects an empty group", () => {
  assert.throws(() => splitEqually(100, []));
});

test("balances: payer is owed, others owe", () => {
  const b = computeBalances([
    { kind: "expense", paidBy: "a", amount: 900, shares: { a: 300, b: 300, c: 300 } },
  ]);
  assert.deepEqual(b, { a: 600, b: -300, c: -300 });
});

test("settlement moves balances toward zero", () => {
  const b = computeBalances([
    { kind: "expense", paidBy: "a", amount: 900, shares: { a: 300, b: 300, c: 300 } },
    { kind: "settlement", from: "b", to: "a", amount: 300 },
  ]);
  assert.equal(b.b, 0);
  assert.equal(b.a, 300);
});

test("suggested settlements zero out every balance", () => {
  const balances = { a: 700, b: -200, c: -500, d: 0 };
  const transfers = suggestSettlements(balances);
  const after = { ...balances };
  for (const t of transfers) {
    after[t.from as keyof typeof after] += t.amount;
    after[t.to as keyof typeof after] -= t.amount;
  }
  assert.ok(Object.values(after).every((v) => v === 0));
  assert.equal(transfers.length, 2);
});
