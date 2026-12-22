import assert from "node:assert/strict";
import { test } from "node:test";
import { wheelDigits } from "./odometer.ts";

const keyOf = (text: string, at: number) => wheelDigits(text)[at].key;

test("rupee places keep their wheel when the number grows", () => {
  // the 0 of ₹980 and the 0 of ₹1,240 are both the units
  assert.equal(keyOf("₹980", 3), keyOf("₹1,240", 5));
  assert.equal(keyOf("₹980", 1), keyOf("₹1,240", 3));
});
test("adding paise doesn't shift the rupee wheels", () => {
  assert.equal(keyOf("₹1,250", 5), keyOf("₹1,250.50", 5));
});
test("only digits roll, and the text is unchanged", () => {
  const parts = wheelDigits("−₹1,20,000.05");
  assert.equal(parts.map((p) => p.char).join(""), "−₹1,20,000.05");
  assert.deepEqual(parts.filter((p) => p.digit !== null).map((p) => p.digit), [1, 2, 0, 0, 0, 0, 0, 5]);
});
test("every part has its own key", () => {
  const keys = wheelDigits("−₹1,20,000.05").map((p) => p.key);
  assert.equal(new Set(keys).size, keys.length);
});
