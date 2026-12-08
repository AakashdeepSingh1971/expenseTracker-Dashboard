import { test } from "node:test";
import assert from "node:assert/strict";
import { formatINR, parseRupees, shiftMonth } from "./money.ts";

test("formatINR uses Indian grouping and shows paise only when present", () => {
  assert.equal(formatINR(125000000), "₹12,50,000");
  assert.equal(formatINR(1900050), "₹19,000.50");
  assert.equal(formatINR(0), "₹0");
});

test("parseRupees accepts common input and rejects junk", () => {
  assert.equal(parseRupees("1,250.5"), 125050);
  assert.equal(parseRupees("₹ 80"), 8000);
  assert.equal(parseRupees("abc"), null);
  assert.equal(parseRupees("1.234"), null);
  assert.equal(parseRupees("-5"), null);
});

test("shiftMonth crosses year boundaries", () => {
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});
